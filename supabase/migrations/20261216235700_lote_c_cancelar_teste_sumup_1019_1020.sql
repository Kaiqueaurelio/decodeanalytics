-- Lote C — limpeza das contas de teste SumUp nº 1019 (R$ 0,01) e
-- nº 1020 (R$ 1,00), criadas em 16/12/2026 e deixadas em aberto porque
-- o botão Cancelar não respondeu. Nenhum link/Pix foi gerado e nada foi
-- pago: são registros de teste, não recebíveis reais (a conta real
-- Approve Eldorado nº 1018, de R$ 300,00, NÃO é tocada).
--
-- Rota backend segura e idempotente: só cancela (nunca apaga) os pedidos
-- que casarem TODAS as guardas exatas abaixo; se qualquer guarda não
-- casar, a migration é um no-op para aquele número. Rodar de novo não
-- muda nada (pedido já cancelado / recebível já cancelado ficam como
-- estão). Sem DELETE em nenhuma tabela: histórico preservado.
--
-- Guardas exatas por pedido:
--   * orders.number = 1019 com total = 0.01, ou 1020 com total = 1.00;
--   * cliente com nome EXATO do teste daquele número
--     ('TESTE SUMUP PIX - APAGAR' no 1019,
--      'TESTE SUMUP PIX 1,00 - APAGAR' no 1020 — conferidos no banco);
--   * existe recebível do pedido com amount = total do pedido,
--     vencimento 2026-12-30 e status em (pendente, vencido, cancelado)
--     — 'cancelado' entra só para a re-execução continuar casando;
--   * pedido ainda não pago (paid = 0): se algo tiver sido pago, não mexe.

DO $$
DECLARE
  v_order_id uuid;
BEGIN
  FOR v_order_id IN
    SELECT o.id
    FROM public.orders o
    JOIN public.clients c ON c.id = o.client_id
    WHERE (o.number, o.total, c.name) IN (
        (1019, 0.01, 'TESTE SUMUP PIX - APAGAR'),
        (1020, 1.00, 'TESTE SUMUP PIX 1,00 - APAGAR')
      )
      AND COALESCE(o.paid, 0) = 0
      AND EXISTS (
        SELECT 1
        FROM public.receivables r
        WHERE r.order_id = o.id
          AND r.amount = o.total
          AND r.due_date = DATE '2026-12-30'
          AND r.status IN ('pendente', 'vencido', 'cancelado')
      )
  LOOP
    -- Cancela o pedido (o trigger sync_order_receivable_after também
    -- cancela o recebível aberto; o UPDATE abaixo é a confirmação
    -- explícita e idempotente do mesmo efeito).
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
