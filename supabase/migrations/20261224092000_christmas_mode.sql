-- Modo Natal desligável em Configurações (neve + gorro na Ella).
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS christmas_mode boolean NOT NULL DEFAULT true;

CREATE OR REPLACE VIEW public.public_company_settings
WITH (security_invoker = false) AS
SELECT
  name, logo_url, whatsapp, instagram, address, show_prices,
  brand_background, brand_primary, brand_secondary, brand_accent,
  hero_title, hero_subtitle, hero_cta_primary, hero_cta_secondary,
  bento_kicker, bento_title, bento_description,
  how_it_works_title, contact_title, contact_description,
  updated_at, christmas_mode
FROM public.company_settings
ORDER BY updated_at DESC
LIMIT 1;

REVOKE ALL ON public.public_company_settings FROM PUBLIC;
GRANT SELECT ON public.public_company_settings TO anon, authenticated, service_role;
