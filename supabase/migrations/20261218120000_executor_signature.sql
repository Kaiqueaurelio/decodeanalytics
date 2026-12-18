-- Assinatura do executor (imagem data URL) para o PDF da OS/comprovante.
-- Lida só pela equipe (RLS de company_settings); a view pública não a expõe.
alter table public.company_settings
  add column if not exists executor_signature text;
