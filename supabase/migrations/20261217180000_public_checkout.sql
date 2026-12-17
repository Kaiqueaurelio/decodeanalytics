-- Checkout público da loja (decisão Kaique 17/12/2026): pedido nasce no
-- servidor via RPC com o segredo compartilhado (hash em billing_config).
-- Preço/total sempre do catálogo do banco; navegador manda só IDs,
-- quantidades, nome, WhatsApp e cupom. Cupom BEMVINDO10 = 10% na 1ª
-- compra, 1 uso por WhatsApp (reserva expira se não pagar em 24h).

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon text NOT NULL,
  whatsapp text NOT NULL,
  order_id uuid REFERENCES public.orders(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (coupon, whatsapp)
);
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.coupon_redemptions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_public_checkout_order(
  p_secret text,
  p_name text,
  p_whatsapp text,
  p_items jsonb,
  p_coupon text DEFAULT NULL,
  p_art_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_whatsapp text := regexp_replace(COALESCE(p_whatsapp, ''), '\D', '', 'g');
  v_name text := left(trim(COALESCE(p_name, '')), 120);
  v_coupon text := upper(trim(COALESCE(p_coupon, '')));
  v_client_id uuid;
  v_order_id uuid;
  v_order_number bigint;
  v_receivable_id uuid;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_total numeric;
  v_item jsonb;
  v_service public.services%ROWTYPE;
  v_qty int;
  v_lines text := '';
  v_pix_key text;
BEGIN
  IF NOT public.billing_webhook_authorized(p_secret) THEN
    RAISE EXCEPTION 'Permissão negada.';
  END IF;
  IF length(v_name) < 2 THEN RAISE EXCEPTION 'Informe seu nome.'; END IF;
  IF length(v_whatsapp) < 10 OR length(v_whatsapp) > 13 THEN
    RAISE EXCEPTION 'Informe um WhatsApp válido com DDD.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 20 THEN
    RAISE EXCEPTION 'Carrinho inválido.';
  END IF;
  IF v_coupon <> '' AND v_coupon <> 'BEMVINDO10' THEN
    RAISE EXCEPTION 'Cupom inválido.';
  END IF;

  -- Valida itens e soma pelo preço do banco.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'quantity')::int, 0);
    SELECT * INTO v_service FROM public.services
      WHERE id = (v_item->>'service_id')::uuid AND active = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Um item do carrinho não está mais disponível.'; END IF;
    IF COALESCE(v_service.base_price, 0) <= 0 THEN
      RAISE EXCEPTION 'O item % é sob consulta: peça pelo WhatsApp.', v_service.name;
    END IF;
    IF v_qty < GREATEST(COALESCE(v_service.min_quantity, 1), 1) OR v_qty > 10000 THEN
      RAISE EXCEPTION 'Quantidade mínima de %: %.', v_service.name,
        GREATEST(COALESCE(v_service.min_quantity, 1), 1);
    END IF;
    v_subtotal := v_subtotal + v_service.base_price * v_qty;
    v_lines := v_lines || format(E'\n• %s — %sx %s', v_service.name, v_qty,
      to_char(v_service.base_price, 'FM999G999D00'));
  END LOOP;

  IF v_coupon = 'BEMVINDO10' THEN
    -- Reserva expirada sem pagamento libera o cupom de novo.
    DELETE FROM public.coupon_redemptions cr
    USING public.receivables r
    WHERE cr.coupon = v_coupon AND cr.whatsapp = v_whatsapp
      AND r.order_id = cr.order_id AND r.status <> 'pago'
      AND cr.created_at < now() - interval '24 hours';
    IF EXISTS (SELECT 1 FROM public.coupon_redemptions
               WHERE coupon = v_coupon AND whatsapp = v_whatsapp) THEN
      RAISE EXCEPTION 'Cupom BEMVINDO10 já usado neste WhatsApp (vale só na 1ª compra).';
    END IF;
    v_discount := round(v_subtotal * 0.10, 2);
  END IF;
  v_total := v_subtotal - v_discount;
  IF v_total < 1 THEN RAISE EXCEPTION 'Total abaixo do mínimo de R$ 1,00.'; END IF;

  SELECT id INTO v_client_id FROM public.clients
    WHERE regexp_replace(COALESCE(whatsapp, ''), '\D', '', 'g') = v_whatsapp
    ORDER BY created_at LIMIT 1;
  IF v_client_id IS NULL THEN
    INSERT INTO public.clients (name, whatsapp, notes)
    VALUES (v_name, v_whatsapp, 'Cliente da loja online (checkout público)')
    RETURNING id INTO v_client_id;
  END IF;

  INSERT INTO public.orders (
    client_id, title, description, total, paid, payment_status,
    production_status, performed_on, service_segment
  ) VALUES (
    v_client_id, 'Pedido da loja online',
    'Pedido criado no checkout público do site.' || v_lines
      || CASE WHEN v_discount > 0
           THEN format(E'\nCupom BEMVINDO10: -%s', to_char(v_discount, 'FM999G999D00'))
           ELSE '' END
      || CASE WHEN NULLIF(trim(COALESCE(p_art_note, '')), '') IS NOT NULL
           THEN E'\nArte/detalhes: ' || left(trim(p_art_note), 500) ELSE '' END,
    v_total, 0, 'nao_pago', 'aguardando_pagamento',
    (now() AT TIME ZONE 'America/Sao_Paulo')::date, 'grafica'
  ) RETURNING id, number INTO v_order_id, v_order_number;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::int;
    SELECT * INTO v_service FROM public.services WHERE id = (v_item->>'service_id')::uuid;
    INSERT INTO public.order_items (order_id, service_id, description, quantity, unit_price, subtotal)
    VALUES (v_order_id, v_service.id, v_service.name, v_qty, v_service.base_price,
            v_service.base_price * v_qty);
  END LOOP;

  INSERT INTO public.receivables (client_id, order_id, amount, status, due_date, notes)
  VALUES (v_client_id, v_order_id, v_total, 'pendente',
          (now() AT TIME ZONE 'America/Sao_Paulo')::date + 1,
          'Pedido da loja online #' || v_order_number)
  RETURNING id INTO v_receivable_id;

  IF v_coupon = 'BEMVINDO10' THEN
    INSERT INTO public.coupon_redemptions (coupon, whatsapp, order_id)
    VALUES (v_coupon, v_whatsapp, v_order_id);
  END IF;

  SELECT pix_key INTO v_pix_key FROM public.company_settings
    ORDER BY updated_at DESC NULLS LAST LIMIT 1;

  RETURN jsonb_build_object(
    'order_id', v_order_id, 'order_number', v_order_number,
    'receivable_id', v_receivable_id, 'subtotal', v_subtotal,
    'discount', v_discount, 'total', v_total, 'pix_key', v_pix_key
  );
END;
$$;
REVOKE ALL ON FUNCTION public.create_public_checkout_order(text, text, text, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_checkout_order(text, text, text, jsonb, text, text)
  TO anon, authenticated, service_role;

-- Grava a cobrança gerada no recebível do pedido público (sem sessão).
CREATE OR REPLACE FUNCTION public.save_public_charge(
  p_secret text, p_receivable_id uuid, p_provider text, p_method text,
  p_checkout_id text, p_url text DEFAULT NULL, p_pix_code text DEFAULT NULL,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.billing_webhook_authorized(p_secret) THEN
    RAISE EXCEPTION 'Permissão negada.';
  END IF;
  UPDATE public.receivables SET
    charge_provider = p_provider, charge_method = p_method,
    charge_checkout_id = p_checkout_id, charge_url = p_url,
    charge_pix_code = p_pix_code, charge_status = 'pendente',
    charge_created_at = now(), charge_expires_at = p_expires_at
  WHERE id = p_receivable_id AND status = 'pendente';
END;
$$;
REVOKE ALL ON FUNCTION public.save_public_charge(text, uuid, text, text, text, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_public_charge(text, uuid, text, text, text, text, text, timestamptz)
  TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
