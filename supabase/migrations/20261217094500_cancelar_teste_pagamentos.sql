-- Limpeza da cobrança avulsa de teste criada em 17/12/2026 no reteste da
-- tela de Pagamentos (QR SumUp Pix gerado, nada pago) e deixada pendente
-- porque o botão Cancelar usava confirm() nativo e não respondeu.
-- A conta real Approve Eldorado nº 1018 (R$ 300,00 pendente) NÃO é tocada.
--
-- Mesmo padrão das limpezas anteriores: só cancela (nunca apaga), guardas
-- exatas, idempotente — se qualquer guarda não casar, é no-op.
-- Guardas: amount=1.00, notes='TESTE PAGAMENTOS 17-12 - APAGAR',
-- cliente 'Cliente Teste', due_date=2026-12-24, status pendente/cancelado.

UPDATE public.receivables r
SET status = 'cancelado',
    cancelled_at = COALESCE(r.cancelled_at, now())
FROM public.clients c
WHERE c.id = r.client_id
  AND r.amount = 1.00
  AND r.notes = 'TESTE PAGAMENTOS 17-12 - APAGAR'
  AND c.name = 'Cliente Teste'
  AND r.due_date = DATE '2026-12-24'
  AND r.status IN ('pendente', 'vencido');
