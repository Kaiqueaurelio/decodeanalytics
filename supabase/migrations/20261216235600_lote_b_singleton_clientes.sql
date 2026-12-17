-- Lote B (Pix/Configurações/Identidade + Clientes): singleton legível na
-- ordem certa e arquivamento de cliente garantido no banco.
-- Idempotente: pode rodar de novo e também se 20261106000100 /
-- 20261107050000 / 20261216220000 já foram aplicadas.

-- 1) Chave PIX da empresa (reafirma as migrations anteriores; o app lê
--    company_settings ordenado por updated_at desc, limit 1).
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS pix_key text;

COMMENT ON COLUMN public.company_settings.pix_key IS
  'Chave PIX usada nas mensagens de cobrança (WhatsApp). Editável em /settings.';

-- 2) updated_at de company_settings precisa andar a cada UPDATE, senão a
--    leitura singleton ordenada por updated_at pode escolher a linha
--    duplicada antiga. Reusa public.set_updated_at() da migration base
--    (recriada aqui para a migration ser autossuficiente).
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS trg_company_settings_updated ON public.company_settings;
CREATE TRIGGER trg_company_settings_updated
  BEFORE UPDATE ON public.company_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3) Clientes: arquivar em vez de apagar (reafirma 20261106000100, que pode
--    não ter sido aplicada — sem archived_at o select da tela de Clientes
--    falhava e a lista vinha vazia em silêncio).
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_clients_archived_at
  ON public.clients (archived_at);

-- 4) PostgREST: recarrega o cache de schema para enxergar pix_key /
--    archived_at sem reiniciar (sem isso o select continua dando
--    "column does not exist" mesmo depois do ALTER TABLE).
NOTIFY pgrst, 'reload schema';
