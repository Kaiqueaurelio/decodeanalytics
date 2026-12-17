-- Garante o salvamento da chave Pix em Configurações: coluna, permissões
-- de tabela e policy de UPDATE do administrador, tudo idempotente.
ALTER TABLE public.company_settings ADD COLUMN IF NOT EXISTS pix_key TEXT;
GRANT SELECT, INSERT, UPDATE ON public.company_settings TO authenticated;
GRANT ALL ON public.company_settings TO service_role;
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cs_update" ON public.company_settings;
CREATE POLICY "cs_update" ON public.company_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));
NOTIFY pgrst, 'reload schema';
