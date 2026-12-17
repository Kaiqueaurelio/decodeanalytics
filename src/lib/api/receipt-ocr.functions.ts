// Leitura de foto de comprovante para lançamento no caixa.
// Reaproveita o gateway de IA já configurado (NVIDIA/Gemini/Lovable), o mesmo
// caminho dos anexos de imagem da Ella. Retorna só a transcrição do texto;
// quem extrai valor/data/forma é parseReceiptText no cliente, e o usuário
// confere tudo antes de confirmar o lançamento. Sem chave configurada,
// falha com erro claro — nunca inventa leitura.

import { createServerFn } from "@tanstack/react-start";
import { generateText } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  createGeminiProvider,
  createLovableGateway,
  createNvidiaProvider,
} from "@/lib/ai-gateway.server";
import { classifyAiError, logAiEvent, newTraceId } from "./ai-logs.server";

const InputSchema = z.object({
  mimeType: z.string().max(120),
  dataBase64: z.string().min(100).max(12_000_000),
});

export const readReceiptPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => InputSchema.parse(value))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: roleRows, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (roleError) throw new Error("Não foi possível verificar suas permissões.");
    const allowed = ["administrador", "financeiro"];
    if (!(roleRows ?? []).some((row) => allowed.includes(row.role))) {
      throw new Error("A leitura de comprovante exige acesso financeiro.");
    }
    if (!data.mimeType.toLowerCase().startsWith("image/")) {
      throw new Error("Envie uma foto do comprovante (imagem).");
    }

    const nvidiaKey = process.env["NVIDIA_API_KEY"];
    const geminiKey = process.env["GEMINI_API_KEY"];
    const lovableKey = process.env["LOVABLE_API_KEY"];
    if (!nvidiaKey && !geminiKey && !lovableKey) {
      throw new Error(
        "Leitura por foto indisponível: nenhum provedor de IA configurado no servidor.",
      );
    }
    const nvidiaModel = process.env["NVIDIA_MODEL"] || "mistralai/mistral-large-4-1t-a52b";
    const nvidiaBaseUrl = process.env["NVIDIA_BASE_URL"] || "https://integrate.api.nvidia.com/v1";
    const provider = nvidiaKey ? "nvidia" : geminiKey ? "google-gemini" : "lovable-ai-gateway";
    const modelName = nvidiaKey
      ? nvidiaModel
      : geminiKey
        ? "gemini-2.5-flash"
        : "google/gemini-2.5-flash";
    const model = nvidiaKey
      ? createNvidiaProvider(nvidiaKey, nvidiaBaseUrl)(nvidiaModel)
      : geminiKey
        ? createGeminiProvider(geminiKey)("gemini-2.5-flash")
        : createLovableGateway(lovableKey as string)("google/gemini-2.5-flash");

    const traceId = newTraceId();
    const startedAt = Date.now();
    let result;
    try {
      result = await generateText({
        model,
        system:
          "Você transcreve comprovantes de pagamento e notas fiscais brasileiros. " +
          "Responda apenas com o texto visível na imagem, linha a linha, sem comentários, " +
          "sem inventar valores e sem corrigir números. Se algo estiver ilegível, escreva [ilegível].",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Transcreva todo o texto deste comprovante, incluindo estabelecimento, data, hora, forma de pagamento e valor total.",
              },
              {
                type: "image",
                image: `data:${data.mimeType};base64,${data.dataBase64}`,
              },
            ],
          },
        ],
      });
    } catch (err) {
      await logAiEvent({
        provider,
        model: modelName,
        endpoint: "/receipt-ocr",
        trace_id: traceId,
        status: "error",
        duration_ms: Date.now() - startedAt,
        user_id: userId,
        ...classifyAiError(err),
      });
      throw err;
    }

    const text = result.text.trim();
    await logAiEvent({
      provider,
      model: modelName,
      endpoint: "/receipt-ocr",
      trace_id: traceId,
      status: text ? "success" : "error",
      duration_ms: Date.now() - startedAt,
      user_id: userId,
      ...(text ? {} : { error_type: "validation", error_message: "OCR sem texto legível" }),
    });
    if (!text) {
      throw new Error("Não consegui ler texto nessa foto. Tente uma foto mais nítida.");
    }
    return { text };
  });
