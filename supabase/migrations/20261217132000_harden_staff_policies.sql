-- Auditoria defensiva 17/12/2026: policies antigas liberavam tabelas
-- internas para QUALQUER usuario autenticado (USING (true)), inclusive
-- conta pendente/sem papel. Aperta para equipe (user_roles), mesmo padrao
-- de 20261126090000. Nao altera dados.

-- cash_closures: fechamento de caixa e financeiro.
DROP POLICY IF EXISTS "auth read cash_closures" ON public.cash_closures;
DROP POLICY IF EXISTS "auth insert cash_closures" ON public.cash_closures;
DROP POLICY IF EXISTS "auth update cash_closures" ON public.cash_closures;
DROP POLICY IF EXISTS "auth delete cash_closures" ON public.cash_closures;
DROP POLICY IF EXISTS "cash_closures_staff" ON public.cash_closures;
CREATE POLICY "cash_closures_staff" ON public.cash_closures
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
  );

-- Briefing/aprovacao: dados de cliente, so equipe.
DROP POLICY IF EXISTS "briefing_links_staff" ON public.briefing_links;
CREATE POLICY "briefing_links_staff" ON public.briefing_links
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  );

DROP POLICY IF EXISTS "client_briefings_staff" ON public.client_briefings;
CREATE POLICY "client_briefings_staff" ON public.client_briefings
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  );

DROP POLICY IF EXISTS "briefing_files_staff" ON public.briefing_files;
CREATE POLICY "briefing_files_staff" ON public.briefing_files
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  );

DROP POLICY IF EXISTS "art_versions_staff" ON public.art_versions;
CREATE POLICY "art_versions_staff" ON public.art_versions
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  );

-- Linha do tempo de producao: leitura/criacao so equipe
-- (update/delete ja eram autor-ou-admin).
DROP POLICY IF EXISTS "Authenticated read production updates" ON public.production_updates;
CREATE POLICY "production_updates_staff_read" ON public.production_updates
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  );
DROP POLICY IF EXISTS "Authenticated insert production updates" ON public.production_updates;
CREATE POLICY "production_updates_staff_insert" ON public.production_updates
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'atendente'::public.app_role)
    OR public.has_role(auth.uid(), 'producao'::public.app_role)
    OR public.has_role(auth.uid(), 'financeiro'::public.app_role)
  );
