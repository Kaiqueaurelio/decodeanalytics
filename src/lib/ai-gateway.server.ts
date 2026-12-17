import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

// Regra do Kaique: IA do site só NVIDIA, com a chave separada deste app
// (NVIDIA_API_KEY nas envs do servidor). Sem provedor reserva.
// mistral-large-4-1t-a52b (EOL 15/12/2026) e llama-3.1-8b-instruct
// (EOL 26/08/2026) retornam 410 Gone em produção. Modelos abaixo foram
// provados com a chave deste app em 17/12/2026: qwen respondeu "Brasília"
// em ~1s com e sem tools; minimax também respondeu (reserva).
export const NVIDIA_DEFAULT_MODEL = "qwen/qwen4-35b-a3b";
export const NVIDIA_FALLBACK_MODEL = "minimaxai/minimax-m3.1-flash";
const NVIDIA_EOL_MODELS = new Set([
  "mistralai/mistral-large-4-1t-a52b",
  "meta/llama-3.1-8b-instruct",
]);
export const NVIDIA_DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";

export function createNvidiaProvider(
  apiKey: string,
  baseURL = NVIDIA_DEFAULT_BASE_URL,
) {
  return createOpenAICompatible({
    name: "nvidia",
    baseURL,
    supportsStructuredOutputs: false,
    headers: { Authorization: `Bearer ${apiKey}` },
  });
}

export type NvidiaModel = {
  provider: "nvidia";
  modelName: string;
  model: ReturnType<ReturnType<typeof createNvidiaProvider>>;
};

/** Modelo NVIDIA das envs do servidor, ou null se a chave não estiver configurada. */
export function resolveNvidiaModel(): NvidiaModel | null {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  if (!apiKey) return null;
  const configured = process.env.NVIDIA_MODEL?.trim();
  const modelName =
    configured && !NVIDIA_EOL_MODELS.has(configured) ? configured : NVIDIA_DEFAULT_MODEL;
  const baseURL = process.env.NVIDIA_BASE_URL?.trim() || NVIDIA_DEFAULT_BASE_URL;
  return { provider: "nvidia", modelName, model: createNvidiaProvider(apiKey, baseURL)(modelName) };
}

export const NVIDIA_NOT_CONFIGURED_MESSAGE =
  "A IA da Ella (NVIDIA) não está configurada no servidor. O administrador precisa conferir a chave NVIDIA deste aplicativo nas variáveis de ambiente.";

/** Modelo reserva NVIDIA (mesma chave) para retry quando o principal falha. */
export function resolveNvidiaFallbackModel(): NvidiaModel | null {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  if (!apiKey) return null;
  const baseURL = process.env.NVIDIA_BASE_URL?.trim() || NVIDIA_DEFAULT_BASE_URL;
  return {
    provider: "nvidia",
    modelName: NVIDIA_FALLBACK_MODEL,
    model: createNvidiaProvider(apiKey, baseURL)(NVIDIA_FALLBACK_MODEL),
  };
}
