-- Lote A (financeiro/SumUp): baixa pelo webhook, trigger sem zerar valor,
-- desfazer atômico, cancelado fora de cobrança e fechamento honesto.
-- Depende das migrations anteriores em ordem (em especial
-- 20261216170000_pdv_finance.sql, que cria cash_entries.box, e
-- 20261216220000_pix_key_and_cancelled_receivables.sql).
-- Idempotente onde dá: pode rodar de novo sem duplicar efeito.

-- 1) Baixa de recebível: a Edge Function (webhook/polling SumUp) chama com
--    service_role e auth.uid() é NULL — sem este guarda a baixa automática
--    sempre caía em "Permissão negada". Usuário logado continua precisando
--    de papel admin/financeiro/atendente (public.user_roles).
--    entry_date no fuso America/Sao_Paulo (o default do banco é UTC e
--    lançava a baixa da noite no dia seguinte).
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
  v_method text := COALESCE(NULLIF(p_payment_method, ''), 'pix');
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT (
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

  IF COALESCE(v_receivable.amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Cobrança com valor zerado não pode ser baixada; corrija o valor antes.';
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
    WHEN v_order_number IS NOT NULL
      THEN 'Pagamento OS #' || v_order_number
    ELSE COALESCE(NULLIF(v_receivable.notes, ''), 'Recebimento')
  END;
  v_category := CASE
    WHEN v_contract_number IS NOT NULL THEN 'Pagamento de contrato'
    WHEN v_order_number IS NOT NULL THEN 'Pagamento de OS'
    ELSE 'Recebimento'
  END;

  UPDATE public.receivables
  SET status = 'pago', paid_at = now(), payment_method = v_method
  WHERE id = p_receivable_id;

  IF NOT EXISTS (
    SELECT 1 FROM public.cash_entries WHERE receivable_id = p_receivable_id
  ) THEN
    INSERT INTO public.cash_entries (
      type, description, category, amount, entry_date,
      client_id, order_id, receivable_id, payment_method, box
    ) VALUES (
      'entrada', v_description, v_category, v_receivable.amount,
      (now() AT TIME ZONE 'America/Sao_Paulo')::date,
      v_receivable.client_id, v_receivable.order_id, v_receivable.id,
      v_method, 'decode'
    );
  END IF;

  IF v_receivable.order_id IS NOT NULL THEN
    UPDATE public.orders
    SET paid = total, payment_status = 'pago_completo'
    WHERE id = v_receivable.order_id;
  END IF;

  RETURN jsonb_build_object('already_paid', false, 'receivable_id', p_receivable_id);
END;
$$;

REVOKE ALL ON FUNCTION public.settle_receivable_and_cash(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_receivable_and_cash(uuid, text) TO authenticated, service_role;

-- Default de entry_date também no fuso da loja, para inserts que não
-- informam a data (a RPC acima já informa explicitamente).
ALTER TABLE public.cash_entries
  ALTER COLUMN entry_date SET DEFAULT (now() AT TIME ZONE 'America/Sao_Paulo')::date;

-- 2) Trigger OS -> recebível: NUNCA zera amount (zerar destruía o valor
--    histórico da cobrança paga e quebrava o desfazer). Só mexe em
--    recebível aberto (pendente/vencido, o mais antigo); pago e cancelado
--    são intocáveis aqui.
CREATE OR REPLACE FUNCTION public.sync_order_receivable_after()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  remaining NUMERIC(12,2);
  open_id UUID;
  has_cancelled BOOLEAN;
BEGIN
  IF NEW.production_status = 'cancelado' THEN
    UPDATE public.receivables
    SET status = 'cancelado'
    WHERE order_id = NEW.id AND status IN ('pendente', 'vencido');
    RETURN NEW;
  END IF;

  remaining := COALESCE(NEW.total, 0) - COALESCE(NEW.paid, 0);

  SELECT id INTO open_id
  FROM public.receivables
  WHERE order_id = NEW.id AND status IN ('pendente', 'vencido')
  ORDER BY created_at ASC, id ASC
  LIMIT 1;

  IF remaining > 0 THEN
    IF open_id IS NOT NULL THEN
      UPDATE public.receivables
      SET amount = remaining,
          due_date = COALESCE(due_date, NEW.deadline)
      WHERE id = open_id;
    ELSE
      SELECT EXISTS (SELECT 1 FROM public.receivables
                     WHERE order_id = NEW.id AND status = 'cancelado')
      INTO has_cancelled;
      -- Sem recebível: cria o fiado. Só pago (total aumentou depois da
      -- baixa): cria um novo pendente pela diferença. Cancelado: não
      -- ressuscita cobrança cancelada.
      IF NOT has_cancelled THEN
        INSERT INTO public.receivables(client_id, order_id, amount, due_date, status)
          VALUES (NEW.client_id, NEW.id, remaining, NEW.deadline, 'pendente');
      END IF;
    END IF;
  ELSE
    -- OS quitada: fecha o recebível aberto PRESERVANDO o valor.
    IF open_id IS NOT NULL THEN
      UPDATE public.receivables
      SET status = 'pago', paid_at = COALESCE(paid_at, now())
      WHERE id = open_id;
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_orders_sync_rec ON public.orders;
CREATE TRIGGER trg_orders_sync_rec AFTER INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.sync_order_receivable_after();

REVOKE ALL ON FUNCTION public.sync_order_receivable_after() FROM PUBLIC, anon, authenticated;

-- Backfill: recebível pago zerado pelo trigger antigo recupera o valor do
-- lançamento de caixa vinculado (a fonte do dinheiro que entrou).
UPDATE public.receivables r
SET amount = sums.total
FROM (
  SELECT receivable_id, SUM(amount) AS total
  FROM public.cash_entries
  WHERE receivable_id IS NOT NULL AND type = 'entrada'
  GROUP BY receivable_id
  HAVING SUM(amount) > 0
) sums
WHERE r.id = sums.receivable_id
  AND COALESCE(r.amount, 0) = 0
  AND r.status = 'pago';

-- Backfill: recebível aberto de OS já cancelada deixa de ser cobrável.
UPDATE public.receivables r
SET status = 'cancelado'
FROM public.orders o
WHERE r.order_id = o.id
  AND o.production_status = 'cancelado'
  AND r.status IN ('pendente', 'vencido');

-- 3) Desfazer baixa de forma atômica (antes eram 3 escritas separadas no
--    cliente: apagar caixa, ajustar OS, reabrir conta — falha no meio
--    deixava caixa e conta inconsistentes).
CREATE OR REPLACE FUNCTION public.undo_receivable_and_cash(
  p_receivable_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_receivable public.receivables%ROWTYPE;
  v_order_status text;
  v_order_total NUMERIC(12,2);
  v_order_deadline date;
  v_amount NUMERIC(12,2);
  v_deleted integer := 0;
  v_next_paid NUMERIC(12,2);
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT (
    public.is_admin(auth.uid()) OR
    public.has_role(auth.uid(), 'financeiro'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'Permissão negada para desfazer baixas.';
  END IF;

  SELECT * INTO v_receivable
  FROM public.receivables
  WHERE id = p_receivable_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cobrança não encontrada.';
  END IF;

  IF v_receivable.status IN ('pendente', 'vencido') THEN
    RETURN jsonb_build_object('already_open', true, 'receivable_id', p_receivable_id);
  END IF;

  IF v_receivable.status = 'cancelado' THEN
    RAISE EXCEPTION 'Cobrança cancelada não tem baixa para desfazer.';
  END IF;

  IF v_receivable.order_id IS NOT NULL THEN
    SELECT production_status, total, deadline
    INTO v_order_status, v_order_total, v_order_deadline
    FROM public.orders WHERE id = v_receivable.order_id;
    IF v_order_status = 'cancelado' THEN
      RAISE EXCEPTION 'OS cancelada: a baixa não pode ser desfeita.';
    END IF;
  END IF;

  -- Valor a reabrir: o da cobrança; se o trigger antigo zerou, o do caixa.
  v_amount := COALESCE(v_receivable.amount, 0);
  IF v_amount <= 0 THEN
    SELECT COALESCE(SUM(amount), 0) INTO v_amount
    FROM public.cash_entries
    WHERE receivable_id = p_receivable_id AND type = 'entrada';
  END IF;
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Não foi possível apurar o valor desta baixa para desfazer.';
  END IF;

  DELETE FROM public.cash_entries WHERE receivable_id = p_receivable_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  UPDATE public.receivables
  SET status = 'pendente',
      paid_at = NULL,
      payment_method = NULL,
      amount = v_amount,
      due_date = COALESCE(due_date, v_order_deadline)
  WHERE id = p_receivable_id;

  IF v_receivable.order_id IS NOT NULL THEN
    SELECT GREATEST(0, COALESCE(paid, 0) - v_amount) INTO v_next_paid
    FROM public.orders WHERE id = v_receivable.order_id;
    UPDATE public.orders
    SET paid = v_next_paid,
        payment_status = CASE
          WHEN v_next_paid <= 0 THEN 'nao_pago'::public.payment_status
          WHEN v_next_paid < COALESCE(v_order_total, 0) THEN 'pago_parcial'::public.payment_status
          ELSE 'pago_completo'::public.payment_status
        END
    WHERE id = v_receivable.order_id;
  END IF;

  RETURN jsonb_build_object(
    'undone', true,
    'receivable_id', p_receivable_id,
    'amount', v_amount,
    'deleted_cash_entries', v_deleted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.undo_receivable_and_cash(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_receivable_and_cash(uuid) TO authenticated, service_role;

-- 4) Fechamento honesto: gaveta não contada (fechamento automático) fica
--    NULL em vez de counted = expected / difference = 0 fabricados.
ALTER TABLE public.cash_closures ALTER COLUMN counted_cash DROP NOT NULL;
ALTER TABLE public.cash_closures ALTER COLUMN difference DROP NOT NULL;

-- Um fechamento por dia, se for seguro: com duplicados antigos o índice
-- único falharia e derrubaria a migration inteira — nesse caso só avisa
-- (limpar duplicados e rodar de novo cria o índice).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.cash_closures
    GROUP BY closure_date HAVING COUNT(*) > 1
  ) THEN
    RAISE NOTICE 'cash_closures tem closure_date duplicado: índice único NÃO criado. Limpe os duplicados e rode esta migration de novo.';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS cash_closures_closure_date_unique
      ON public.cash_closures (closure_date);
  END IF;
END $$;
