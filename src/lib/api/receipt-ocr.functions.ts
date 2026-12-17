// Leitura de foto de comprovante para lançamento no caixa.
// IA só NVIDIA (chave separada deste app), o mesmo
// caminho dos anexos de imagem da Ella. Retorna só a transcrição do texto;
// quem extrai valor/data/forma é parseReceiptText no cliente, e o usuário
// confere tudo antes de confirmar o lançamento. Sem chave configurada,
// falha com erro claro — nunca inventa leitura.

import { createServerFn } from "@tanstack/react-start";
import { generateText } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NVIDIA_NOT_CONFIGURED_MESSAGE, resolveNvidiaModel } from "@/lib/ai-gateway.server";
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

    const ai = resolveNvidiaModel();
    if (!ai) throw new Error(NVIDIA_NOT_CONFIGURED_MESSAGE);
    const provider = ai.provider;
    const modelName = ai.modelName;
    const model = ai.model;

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
