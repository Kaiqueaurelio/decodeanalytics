-- Vitrine pública precisa ler whatsapp/show_prices/textos da landing, mas
-- company_settings só é legível pela equipe (RLS) e contém pix_key/documento.
-- View só com campos seguros; security_invoker=false (dono) para o anônimo
-- enxergar a linha sem abrir a tabela. Não altera show_prices nem preços:
-- o interruptor "Exibir preços na landing page" continua como o Kaique
-- deixou; ligar é em Configurações > marcar > Salvar Alterações.
CREATE OR REPLACE VIEW public.public_company_settings
WITH (security_invoker = false) AS
SELECT
  name,
  logo_url,
  whatsapp,
  instagram,
  address,
  show_prices,
  brand_background,
  brand_primary,
  brand_secondary,
  brand_accent,
  hero_title,
  hero_subtitle,
  hero_cta_primary,
  hero_cta_secondary,
  bento_kicker,
  bento_title,
  bento_description,
  how_it_works_title,
  contact_title,
  contact_description,
  updated_at
FROM public.company_settings
ORDER BY updated_at DESC
LIMIT 1;

REVOKE ALL ON public.public_company_settings FROM PUBLIC;
GRANT SELECT ON public.public_company_settings TO anon, authenticated, service_role;
