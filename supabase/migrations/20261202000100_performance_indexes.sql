-- Additive, non-destructive performance indexes for high-frequency queries.
-- Uses existence guards so applying this migration is idempotent and safe.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'services') THEN
    CREATE INDEX IF NOT EXISTS idx_services_active_category_name
      ON public.services (active, category, name);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'orders') THEN
    CREATE INDEX IF NOT EXISTS idx_orders_status_created_at
      ON public.orders (status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_client_created_at
      ON public.orders (client_id, created_at DESC);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'receivables') THEN
    CREATE INDEX IF NOT EXISTS idx_receivables_status_due_date
      ON public.receivables (status, due_date);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'clients') THEN
    CREATE INDEX IF NOT EXISTS idx_clients_active_name
      ON public.clients (name) WHERE deleted_at IS NULL;
  END IF;
END $$;
