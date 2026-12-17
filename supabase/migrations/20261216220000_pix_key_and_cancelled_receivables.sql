-- Lote 1 (dinheiro): chave PIX persistindo e cobrança cancelada não baixável.
-- Idempotente: pode rodar mesmo se 20261107050000 já foi aplicada.

-- 1) Chave PIX da empresa (reafirma 20261107050000_add_company_pix_key.sql).
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS pix_key text;

COMMENT ON COLUMN public.company_settings.pix_key IS
  'Chave PIX usada nas mensagens de cobrança (WhatsApp). Editável em /settings.';

-- 2) OS cancelada não gera nem mantém recebível cobrável: o trigger de
--    sincronização cancela o fiado pendente/vencido e não recria cobrança.
CREATE OR REPLACE FUNCTION public.sync_order_receivable_after()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE remaining NUMERIC(12,2); rec_id UUID;
BEGIN
  IF NEW.production_status = 'cancelado' THEN
    UPDATE public.receivables
    SET status = 'cancelado'
    WHERE order_id = NEW.id AND status IN ('pendente', 'vencido');
    RETURN NEW;
  END IF;
  remaining := COALESCE(NEW.total,0) - COALESCE(NEW.paid,0);
  SELECT id INTO rec_id FROM public.receivables WHERE order_id = NEW.id LIMIT 1;
  IF remaining > 0 THEN
    IF rec_id IS NULL THEN
      INSERT INTO public.receivables(client_id, order_id, amount, due_date, status)
        VALUES (NEW.client_id, NEW.id, remaining, NEW.deadline, 'pendente');
    ELSE
      UPDATE public.receivables SET amount = remaining, due_date = NEW.deadline WHERE id = rec_id;
    END IF;
  ELSIF rec_id IS NOT NULL THEN
    UPDATE public.receivables
    SET amount = 0, status = 'pago', paid_at = COALESCE(paid_at, now())
    WHERE id = rec_id AND status <> 'cancelado';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_orders_sync_rec ON public.orders;
CREATE TRIGGER trg_orders_sync_rec AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.sync_order_receivable_after();

REVOKE ALL ON FUNCTION public.sync_order_receivable_after() FROM PUBLIC, anon, authenticated;

-- Backfill: recebível em aberto de OS já cancelada deixa de ser cobrável.
UPDATE public.receivables r
SET status = 'cancelado'
FROM public.orders o
WHERE r.order_id = o.id
  AND o.production_status = 'cancelado'
  AND r.status IN ('pendente', 'vencido');

-- 3) Baixa de recebível (Caixa/Recebíveis/Assinaturas) recusa cobrança
--    cancelada ou de OS cancelada. Base: versão de 20261107060000.
CREATE OR REPLACE FUNCTION public.settle_receivable_and_cash(
  p_receivable_id uuid,
  p_payment_method text DEFAULT 'pix'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_receivable public.receivables%ROWTYPE;
  v_contract_number bigint;
  v_contract_title text;
  v_order_number bigint;
  v_order_status text;
  v_description text;
  v_category text;
BEGIN
  IF NOT (
    public.is_admin(auth.uid()) OR
    public.has_role(auth.uid(), 'financeiro'::public.app_role) OR
    public.has_role(auth.uid(), 'atendente'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'Permissão negada para baixar recebimentos.';
  END IF;

  SELECT * INTO v_receivable
  FROM public.receivables
  WHERE id = p_receivable_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cobrança não encontrada.';
  END IF;

  IF v_receivable.status = 'pago' THEN
    RETURN jsonb_build_object('already_paid', true, 'receivable_id', p_receivable_id);
  END IF;

  IF v_receivable.status = 'cancelado' THEN
    RAISE EXCEPTION 'Cobrança cancelada não pode ser baixada.';
  END IF;

  IF v_receivable.service_contract_id IS NOT NULL THEN
    SELECT number, title INTO v_contract_number, v_contract_title
    FROM public.service_contracts WHERE id = v_receivable.service_contract_id;
  END IF;
  IF v_receivable.order_id IS NOT NULL THEN
    SELECT number, production_status INTO v_order_number, v_order_status
    FROM public.orders WHERE id = v_receivable.order_id;
    IF v_order_status = 'cancelado' THEN
      RAISE EXCEPTION 'OS cancelada não pode ser cobrada nem baixada.';
    END IF;
  END IF;

  v_description := CASE
    WHEN v_contract_number IS NOT NULL
      THEN 'Pagamento contrato #' || v_contract_number || COALESCE(' · ' || v_contract_title, '')
    ELSE 'Pagamento OS #' || COALESCE(v_order_number::text, '')
  END;
  v_category := CASE
    WHEN v_contract_number IS NOT NULL THEN 'Pagamento de contrato'
    ELSE 'Pagamento de OS'
  END;

  UPDATE public.receivables
  SET status = 'pago', paid_at = now(), payment_method = COALESCE(NULLIF(p_payment_method, ''), 'pix')
  WHERE id = p_receivable_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.cash_entries WHERE receivable_id = p_receivable_id
  ) THEN
    INSERT INTO public.cash_entries (
      type, description, category, amount, client_id, order_id, receivable_id, payment_method
    ) VALUES (
      'entrada', v_description, v_category, v_receivable.amount,
      v_receivable.client_id, v_receivable.order_id, v_receivable.id,
      COALESCE(NULLIF(p_payment_method, ''), 'pix')
    );
  END IF;

  IF v_receivable.order_id IS NOT NULL THEN
    UPDATE public.orders SET paid = total WHERE id = v_receivable.order_id;
  END IF;

  RETURN jsonb_build_object('already_paid', false, 'receivable_id', p_receivable_id);
END;
$$;

REVOKE ALL ON FUNCTION public.settle_receivable_and_cash(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_receivable_and_cash(uuid, text) TO authenticated, service_role;
