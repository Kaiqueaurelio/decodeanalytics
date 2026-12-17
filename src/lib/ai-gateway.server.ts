import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

// Regra do Kaique: IA do site só NVIDIA, com a chave separada deste app
// (NVIDIA_API_KEY nas envs do servidor). Sem provedor reserva.
export const NVIDIA_DEFAULT_MODEL = "mistralai/mistral-large-4-1t-a52b";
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
  const modelName = process.env.NVIDIA_MODEL?.trim() || NVIDIA_DEFAULT_MODEL;
  const baseURL = process.env.NVIDIA_BASE_URL?.trim() || NVIDIA_DEFAULT_BASE_URL;
  return { provider: "nvidia", modelName, model: createNvidiaProvider(apiKey, baseURL)(modelName) };
}

export const NVIDIA_NOT_CONFIGURED_MESSAGE =
  "A IA da Ella (NVIDIA) não está configurada no servidor. O administrador precisa conferir a chave NVIDIA deste aplicativo nas variáveis de ambiente.";
