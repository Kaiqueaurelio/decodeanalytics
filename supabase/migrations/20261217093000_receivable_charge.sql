-- Cobrança gerada no app (SumUp/Stripe): persistir o necessário para
-- reabrir link/QR depois, sem guardar segredo. Idempotente.
alter table public.receivables
  add column if not exists charge_provider text,
  add column if not exists charge_method text,
  add column if not exists charge_checkout_id text,
  add column if not exists charge_url text,
  add column if not exists charge_pix_code text,
  add column if not exists charge_status text,
  add column if not exists charge_created_at timestamptz,
  add column if not exists charge_expires_at timestamptz;

notify pgrst, 'reload schema';
