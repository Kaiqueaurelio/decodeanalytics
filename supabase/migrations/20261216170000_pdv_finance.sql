-- PDV + dashboard financeiro Decode Analytics.
-- Estruturas que faltavam: contas a pagar, configurações financeiras
-- (metas, orçamento por categoria, favoritos), caixa Decode/Pessoal no
-- lançamento, desconto estruturado no pedido e seed do catálogo de 42 itens.
-- O app funciona antes desta migration via fallback em cash_entries
-- (categorias __decode_*); ao aplicar, os dados internos são migrados abaixo.

-- 1) Caixa Decode/Pessoal no lançamento (backfill do marcador nas notas).
ALTER TABLE public.cash_entries
  ADD COLUMN IF NOT EXISTS box TEXT NOT NULL DEFAULT 'decode'
  CHECK (box IN ('decode', 'pessoal'));

UPDATE public.cash_entries
SET box = 'pessoal'
WHERE notes LIKE '%[caixa:pessoal]%' AND box = 'decode';

-- 2) Desconto estruturado no pedido/venda.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS discount NUMERIC(12,2) NOT NULL DEFAULT 0;

-- 3) Configurações financeiras (metas, tetos por categoria, favoritos).
CREATE TABLE IF NOT EXISTS public.finance_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.finance_settings TO authenticated;
GRANT ALL ON public.finance_settings TO service_role;
ALTER TABLE public.finance_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "finance_settings_read" ON public.finance_settings;
CREATE POLICY "finance_settings_read" ON public.finance_settings FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'financeiro'));
DROP POLICY IF EXISTS "finance_settings_write" ON public.finance_settings;
CREATE POLICY "finance_settings_write" ON public.finance_settings FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'financeiro'));
DROP POLICY IF EXISTS "finance_settings_update" ON public.finance_settings;
CREATE POLICY "finance_settings_update" ON public.finance_settings FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'financeiro'))
  WITH CHECK (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'financeiro'));
DROP POLICY IF EXISTS "finance_settings_delete" ON public.finance_settings;
CREATE POLICY "finance_settings_delete" ON public.finance_settings FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

-- Migra a configuração gravada no fallback (__decode_finance__) e limpa o registro interno.
INSERT INTO public.finance_settings (key, value)
SELECT description, notes::jsonb
FROM public.cash_entries
WHERE category = '__decode_finance__' AND notes IS NOT NULL
ON CONFLICT (key) DO NOTHING;
DELETE FROM public.cash_entries WHERE category = '__decode_finance__';

-- 4) Contas a pagar.
CREATE TABLE IF NOT EXISTS public.payables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  description TEXT NOT NULL,
  supplier TEXT,
  category TEXT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'cancelado')),
  paid_at TIMESTAMPTZ,
  payment_method TEXT,
  cash_entry_id UUID REFERENCES public.cash_entries(id) ON DELETE SET NULL,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payables_due_date ON public.payables(due_date);
CREATE INDEX IF NOT EXISTS idx_payables_status ON public.payables(status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payables TO authenticated;
GRANT ALL ON public.payables TO service_role;
ALTER TABLE public.payables ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payables_read" ON public.payables;
CREATE POLICY "payables_read" ON public.payables FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'financeiro'));
DROP POLICY IF EXISTS "payables_insert" ON public.payables;
CREATE POLICY "payables_insert" ON public.payables FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'financeiro'));
DROP POLICY IF EXISTS "payables_update" ON public.payables;
CREATE POLICY "payables_update" ON public.payables FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'financeiro'))
  WITH CHECK (public.is_admin(auth.uid()) OR public.has_role(auth.uid(), 'financeiro'));
DROP POLICY IF EXISTS "payables_delete" ON public.payables;
CREATE POLICY "payables_delete" ON public.payables FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

-- Migra contas a pagar do fallback (__decode_payable__) e limpa os registros internos.
INSERT INTO public.payables
  (description, supplier, category, amount, due_date, status, paid_at, payment_method, notes)
SELECT
  description,
  notes::jsonb ->> 'supplier',
  notes::jsonb ->> 'category',
  amount,
  NULLIF(entry_date, DATE '1970-01-01'),
  COALESCE(notes::jsonb ->> 'status', 'pendente'),
  NULLIF(notes::jsonb ->> 'paid_at', '')::timestamptz,
  notes::jsonb ->> 'payment_method',
  notes::jsonb ->> 'notes'
FROM public.cash_entries
WHERE category = '__decode_payable__';
DELETE FROM public.cash_entries WHERE category = '__decode_payable__';

-- 5) Seed do catálogo inicial (42 itens). Só insere o que faltar por nome/slug;
--    nunca sobrescreve preço ou estado editado. Sob consulta = base_price 0.
--    Cobertura de eventos e festas entra oculta (active = false).
INSERT INTO public.services
  (name, slug, category, short_description, description, base_price, unit, active, billing_type)
SELECT v.name, v.slug, v.category, v.description, v.description, v.price, 'un', v.active, 'avulso'
FROM (VALUES
  ('Game Dash v_1.0 (Template)', 'game-dash-v-1-0-template', 'Templates Digitais', 'Template digital Game Dash v_1.0.', 35::numeric, true),
  ('HackPrompt ChatGPT', 'hackprompt-chatgpt', 'Templates Digitais', 'Coleção de prompts para ChatGPT.', 29.99::numeric, true),
  ('Planejamento social media', 'planejamento-social-media', 'Social Media', 'Template de planejamento para redes sociais.', 27.99::numeric, true),
  ('Planner 2025: administrando sua vida', 'planner-2025-administrando-sua-vida', 'Templates Digitais', 'Planner digital 2025 para organização pessoal.', 21.99::numeric, true),
  ('Cards - Advanced (Template)', 'cards-advanced-template', 'Templates Digitais', 'Template de cards avançado.', 27.90::numeric, true),
  ('Planner de estudos', 'planner-de-estudos', 'Templates Digitais', 'Planner digital para estudos.', 30::numeric, true),
  ('Tratamento de pele no Photoshop', 'tratamento-de-pele-no-photoshop', 'Design Gráfico', 'Tratamento de pele em foto no Photoshop.', 35::numeric, true),
  ('Planner Book (Template)', 'planner-book-template', 'Templates Digitais', 'Template Planner Book.', 30::numeric, true),
  ('Registro de hábitos', 'registro-de-habitos', 'Templates Digitais', 'Template de registro de hábitos.', 35::numeric, true),
  ('Mapeamento de Metas e Habit Tracker', 'mapeamento-de-metas-e-habit-tracker', 'Templates Digitais', 'Mapeamento de metas e rastreador de hábitos.', 35::numeric, true),
  ('Banners acadêmicos', 'banners-academicos', 'Banners', 'Banner acadêmico personalizado. Solicite um orçamento.', 0::numeric, true),
  ('Trabalhos acadêmicos', 'trabalhos-academicos', 'Design Gráfico', 'Apoio em trabalhos acadêmicos. Solicite um orçamento.', 0::numeric, true),
  ('Restauração de imagens', 'restauracao-de-imagens', 'Design Gráfico', 'Restauração de fotos e imagens antigas.', 40::numeric, true),
  ('Remoção de objetos e pessoas', 'remocao-de-objetos-e-pessoas', 'Design Gráfico', 'Remoção de objetos e pessoas de imagens.', 55::numeric, true),
  ('Remoção de fundo de imagens', 'remocao-de-fundo-de-imagens', 'Design Gráfico', 'Remoção de fundo de imagens.', 45::numeric, true),
  ('Panfletos e flyers', 'panfletos-e-flyers', 'Panfletos', 'Panfletos e flyers personalizados. Solicite um orçamento.', 0::numeric, true),
  ('Pacote Office 365 Personal Plus', 'pacote-office-365-personal-plus', 'Programação', 'Pacote Office 365 Personal Plus.', 50::numeric, true),
  ('Laminação e plastificação', 'laminacao-e-plastificacao', 'Laminação e Plastificação', 'Laminação e plastificação de materiais. Solicite um orçamento.', 0::numeric, true),
  ('Grandes tiragens de cartazes e panfletos', 'grandes-tiragens-de-cartazes-e-panfletos', 'Cartazes', 'Produção em grandes tiragens. Solicite um orçamento.', 0::numeric, true),
  ('Gestão de mídias sociais', 'gestao-de-midias-sociais', 'Social Media', 'Gestão mensal de mídias sociais.', 170::numeric, true),
  ('Formatação de computadores e notebooks sem backup', 'formatacao-de-computadores-e-notebooks-sem-backup', 'Manutenção de Computadores', 'Formatação sem backup dos arquivos.', 50::numeric, true),
  ('Encadernação de TCC e trabalhos acadêmicos', 'encadernacao-de-tcc-e-trabalhos-academicos', 'Encadernação', 'Encadernação de TCC e trabalhos acadêmicos. Solicite um orçamento.', 0::numeric, true),
  ('Edição de vídeos', 'edicao-de-videos', 'Design Gráfico', 'Edição de vídeos.', 60::numeric, true),
  ('Formatação de Android com backup', 'formatacao-de-android-com-backup', 'Manutenção de Computadores', 'Formatação de celular Android com backup.', 55::numeric, true),
  ('Formatação de iOS', 'formatacao-de-ios', 'Manutenção de Computadores', 'Formatação de iPhone/iOS.', 80::numeric, true),
  ('Formatação de Android', 'formatacao-de-android', 'Manutenção de Computadores', 'Formatação de celular Android.', 35::numeric, true),
  ('Formatação de computadores e notebooks com backup', 'formatacao-de-computadores-e-notebooks-com-backup', 'Manutenção de Computadores', 'Formatação com backup dos arquivos.', 100::numeric, true),
  ('Edição de áudio', 'edicao-de-audio', 'Design Gráfico', 'Edição de áudio.', 35::numeric, true),
  ('Design para redes sociais mensal', 'design-para-redes-sociais-mensal', 'Social Media', 'Design mensal para redes sociais.', 180::numeric, true),
  ('Design para mídias sociais avulso', 'design-para-midias-sociais-avulso', 'Social Media', 'Design avulso para mídias sociais.', 45::numeric, true),
  ('Criação de apps', 'criacao-de-apps', 'Programação', 'Criação de aplicativos.', 150::numeric, true),
  ('Criação de identidade visual', 'criacao-de-identidade-visual', 'Design Gráfico', 'Criação de identidade visual completa.', 120::numeric, true),
  ('Criação de sites', 'criacao-de-sites', 'Programação', 'Criação de sites.', 95::numeric, true),
  ('Cartões de visitas personalizados', 'cartoes-de-visitas-personalizados', 'Cartões', 'Cartões de visita personalizados.', 60::numeric, true),
  ('Adesivos personalizados', 'adesivos-personalizados', 'Adesivos', 'Adesivos personalizados. Solicite um orçamento.', 0::numeric, true),
  ('Convites personalizados', 'convites-personalizados', 'Convites', 'Convites personalizados. Solicite um orçamento.', 0::numeric, true),
  ('Copos térmicos personalizados', 'copos-termicos-personalizados', 'Copos Térmicos', 'Copos térmicos personalizados. Solicite um orçamento.', 0::numeric, true),
  ('Cobertura de eventos e festas', 'cobertura-de-eventos-e-festas', 'Eventos', 'Cobertura de eventos e festas.', 320::numeric, false),
  ('Canecas personalizadas', 'canecas-personalizadas', 'Canecas', 'Caneca personalizada com sua arte.', 37::numeric, true),
  ('Caderno de estudos', 'caderno-de-estudos', 'Templates Digitais', 'Caderno de estudos.', 10::numeric, true),
  ('Animamos suas fotos antigas', 'animamos-suas-fotos-antigas', 'Design Gráfico', 'Animação de fotos antigas.', 65::numeric, true),
  ('Camisetas personalizadas', 'camisetas-personalizadas', 'Camisetas', 'Camiseta personalizada.', 45::numeric, true)
) AS v(name, slug, category, description, price, active)
WHERE NOT EXISTS (
  SELECT 1 FROM public.services s
  WHERE s.slug = v.slug OR lower(s.name) = lower(v.name)
)
ON CONFLICT (slug) DO NOTHING;
