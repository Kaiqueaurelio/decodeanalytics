-- OS #1029 (Approve Eldorado, impressora Elgin) foi paga em DINHEIRO
-- em 18/12/2026 e baixada em 20/12/2026, mas a tela de baixa manual
-- não deixava escolher a forma e o lançamento entrou rotulado "pix".
-- Kaique aprovou a correção em 20/12/2026. Idempotente e guardada:
-- só toca o recebível/lançamento da #1029, sem duplicar nada.
UPDATE public.receivables r
SET payment_method = 'dinheiro'
FROM public.orders o
WHERE r.order_id = o.id
  AND o.number = 1029
  AND r.status = 'pago'
  AND r.amount = 170
  AND lower(coalesce(r.payment_method, '')) = 'pix';

UPDATE public.cash_entries ce
SET payment_method = 'dinheiro'
FROM public.orders o
WHERE ce.order_id = o.id
  AND o.number = 1029
  AND ce.amount = 170
  AND ce.description = 'Pagamento OS #1029'
  AND lower(coalesce(ce.payment_method, '')) = 'pix';
