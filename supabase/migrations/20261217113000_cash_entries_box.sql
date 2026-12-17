-- Correção da baixa SumUp/Stripe (SETTLE_FAILED, 17/12/2026): a RPC
-- settle_receivable_and_cash insere em cash_entries.box, mas a coluna
-- criada em 20261216170000_pdv_finance.sql nunca foi aplicada no banco
-- do Lovable (o frontend tinha fallback por marcador nas notas, a RPC
-- não). Resultado: todo settle falhava com 42703 (column "box" does
-- not exist) e o Pix pago não baixava. Idempotente.

ALTER TABLE public.cash_entries
  ADD COLUMN IF NOT EXISTS box TEXT NOT NULL DEFAULT 'decode';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cash_entries_box_check'
      AND conrelid = 'public.cash_entries'::regclass
  ) THEN
    ALTER TABLE public.cash_entries
      ADD CONSTRAINT cash_entries_box_check CHECK (box IN ('decode', 'pessoal'));
  END IF;
END $$;

UPDATE public.cash_entries
SET box = 'pessoal'
WHERE notes LIKE '%[caixa:pessoal]%' AND box = 'decode';

NOTIFY pgrst, 'reload schema';
