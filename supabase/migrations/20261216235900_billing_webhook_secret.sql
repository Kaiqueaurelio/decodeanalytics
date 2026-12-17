-- Cobrança na Vercel (rotas /api/billing/*): as Edge Functions do
-- Supabase/Lovable nunca foram deployadas (404, página vazia, sem botão de
-- deploy e Lovable sem créditos), então SumUp/Stripe migraram para o
-- servidor da Vercel. Lá não há SUPABASE_SERVICE_ROLE_KEY: o checkout roda
-- com a sessão do administrador (RLS) e o webhook, sem JWT, baixa via esta
-- RPC apresentando um segredo compartilhado (BILLING_WEBHOOK_SECRET na env
-- da Vercel). O banco guarda só o sha256 hex do segredo em billing_config;
-- o valor em claro nunca entra no repo nem nesta migration.
-- Idempotente: pode rodar de novo sem duplicar efeito. Depende do lote A
-- (20261216235500), cuja lógica de baixa é mantida integralmente aqui.

-- 1) Configuração da cobrança: só o hash do segredo do webhook.
--    RLS ligado e NENHUMA policy: anon/authenticated não leem nem escrevem;
--    só service_role e funções security definer enxergam a tabela.
CREATE TABLE IF NOT EXISTS public.billing_config (
  key text PRIMARY KEY,
  value_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.billing_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.billing_config FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.billing_config IS
  'Hash (sha256 hex) do segredo de webhook da cobrança na Vercel. Sem policies: só definer/service_role.';

-- 2) Baixa de recebível com terceiro caminho de autorização: o segredo do
--    webhook. Mesma lógica do lote A; muda só a assinatura e o guarda.
--    A assinatura antiga de 2 args sai para não ficar overload ambíguo
--    (chamadas de 2 args resolvem nos defaults da nova).
DROP FUNCTION IF EXISTS public.settle_receivable_and_cash(uuid, text);

CREATE OR REPLACE FUNCTION public.settle_receivable_and_cash(
  p_receivable_id uuid,
  p_payment_method text DEFAULT 'pix',
  p_webhook_secret text DEFAULT NULL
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
    public.has_role(auth.uid(), 'atendente'::public.app_role) OR
    (
      -- Webhook na Vercel (sem JWT e sem service_role): segredo
      -- compartilhado conferido contra o sha256 guardado em
      -- billing_config. Sem segredo correto, anon cai na negação abaixo.
      p_webhook_secret IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.billing_config
        WHERE key = 'webhook_secret'
          AND value_hash = encode(sha256(convert_to(p_webhook_secret, 'utf8')), 'hex')
      )
    )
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

REVOKE ALL ON FUNCTION public.settle_receivable_and_cash(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_receivable_and_cash(uuid, text, text)
  TO anon, authenticated, service_role;

-- PostgREST: recarrega o cache de schema para enxergar a nova assinatura.
NOTIFY pgrst, 'reload schema';
