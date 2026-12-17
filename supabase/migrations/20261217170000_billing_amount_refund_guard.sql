-- Furos de pagamento (Reel 17/12/2026): valor pago no provedor precisa
-- bater com o valor da conta no banco antes da baixa, e reembolso desfaz
-- a baixa. Webhook sem JWT só acessa via segredo compartilhado (hash em
-- billing_config), igual à baixa. Idempotente.

CREATE OR REPLACE FUNCTION public.billing_webhook_authorized(p_secret text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_secret IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.billing_config
    WHERE key = 'webhook_secret'
      AND value_hash = encode(sha256(convert_to(p_secret, 'utf8')), 'hex')
  );
$$;
REVOKE ALL ON FUNCTION public.billing_webhook_authorized(text) FROM PUBLIC, anon, authenticated;

-- Valor esperado da conta (centavos) para o webhook conferir contra o
-- valor realmente pago no provedor. Sem segredo válido: NULL.
CREATE OR REPLACE FUNCTION public.billing_receivable_amount_cents(
  p_receivable_id uuid,
  p_webhook_secret text DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_amount numeric;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT public.is_admin(auth.uid())
     AND NOT public.billing_webhook_authorized(p_webhook_secret) THEN
    RETURN NULL;
  END IF;
  SELECT amount INTO v_amount FROM public.receivables WHERE id = p_receivable_id;
  IF v_amount IS NULL THEN RETURN NULL; END IF;
  RETURN round(v_amount * 100)::bigint;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_receivable_amount_cents(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.billing_receivable_amount_cents(uuid, text)
  TO anon, authenticated, service_role;

-- Reembolso confirmado no provedor: volta a conta para pendente, lança
-- estorno no caixa (não apaga histórico) e marca a cobrança.
CREATE OR REPLACE FUNCTION public.unsettle_receivable_refund(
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
  v_method text := COALESCE(NULLIF(p_payment_method, ''), 'pix');
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT public.is_admin(auth.uid())
     AND NOT public.billing_webhook_authorized(p_webhook_secret) THEN
    RAISE EXCEPTION 'Permissão negada para estornar recebimentos.';
  END IF;

  SELECT * INTO v_receivable FROM public.receivables
  WHERE id = p_receivable_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cobrança não encontrada.'; END IF;
  IF v_receivable.status IS DISTINCT FROM 'pago' THEN
    RETURN jsonb_build_object('already_unsettled', true, 'receivable_id', p_receivable_id);
  END IF;

  UPDATE public.receivables
  SET status = 'pendente', paid_at = NULL, charge_status = 'reembolsado'
  WHERE id = p_receivable_id;

  INSERT INTO public.cash_entries (
    type, description, category, amount, entry_date,
    client_id, order_id, receivable_id, payment_method, box
  ) VALUES (
    'saida', 'Estorno de recebimento (reembolso ' || v_method || ')',
    'Estorno', v_receivable.amount,
    (now() AT TIME ZONE 'America/Sao_Paulo')::date,
    v_receivable.client_id, v_receivable.order_id, v_receivable.id,
    v_method, 'decode'
  );

  IF v_receivable.order_id IS NOT NULL THEN
    UPDATE public.orders
    SET paid = GREATEST(COALESCE(total, 0) - COALESCE(v_receivable.amount, 0), 0),
        payment_status = 'pendente'
    WHERE id = v_receivable.order_id;
  END IF;

  RETURN jsonb_build_object('already_unsettled', false, 'receivable_id', p_receivable_id);
END;
$$;
REVOKE ALL ON FUNCTION public.unsettle_receivable_refund(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unsettle_receivable_refund(uuid, text, text)
  TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
