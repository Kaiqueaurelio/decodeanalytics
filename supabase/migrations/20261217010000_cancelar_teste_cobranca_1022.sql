-- Limpeza da conta de teste nº 1022 (R$ 1,00), criada em 17/12/2026 no
-- teste ao vivo de cobrança SumUp/Stripe (links gerados, nada pago) e
-- deixada pendente porque o botão Excluir da OS não respondeu.
-- A conta real Approve Eldorado nº 1018 (R$ 300,00 pendente) NÃO é tocada.
--
-- Mesmo padrão do lote C: só cancela (nunca apaga), guardas exatas,
-- idempotente — se qualquer guarda não casar, é no-op.
-- Guardas: number=1022, total=1.00, cliente 'TESTE COBRANCA 17-12 - APAGAR',
-- paid=0, recebível amount=1.00 vencimento 2026-12-24 status
-- pendente/vencido/cancelado.

DO $$
DECLARE
  v_order_id uuid;
BEGIN
  FOR v_order_id IN
    SELECT o.id
    FROM public.orders o
    JOIN public.clients c ON c.id = o.client_id
    WHERE (o.number, o.total, c.name) = (1022, 1.00, 'TESTE COBRANCA 17-12 - APAGAR')
      AND COALESCE(o.paid, 0) = 0
      AND EXISTS (
        SELECT 1
        FROM public.receivables r
        WHERE r.order_id = o.id
          AND r.amount = o.total
          AND r.due_date = DATE '2026-12-24'
          AND r.status IN ('pendente', 'vencido', 'cancelado')
      )
  LOOP
    UPDATE public.orders
    SET production_status = 'cancelado',
        paid = 0,
        payment_status = 'nao_pago'
    WHERE id = v_order_id
      AND production_status <> 'cancelado';

    UPDATE public.receivables
    SET status = 'cancelado'
    WHERE order_id = v_order_id
      AND status IN ('pendente', 'vencido');
  END LOOP;
END $$;
