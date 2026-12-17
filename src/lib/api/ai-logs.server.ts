// Registra eventos e falhas do gateway de IA em ai_provider_logs.
// Roda apenas em servidor (usa supabaseAdmin para bypass de RLS).
import type { Json } from "@/integrations/supabase/types";
import { isRecord } from "@/lib/utils";

export type AiLogInput = {
  provider: string;
  model?: string;
  endpoint: string;
  trace_id: string;
  status: "success" | "error";
  http_status?: number;
  error_type?: string;
  error_message?: string;
  duration_ms?: number;
  user_id?: string | null;
  ip?: string | null;
  extra?: Record<string, Json>;
};

function prop(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function numberProp(value: unknown, key: string): number | undefined {
  const found = prop(value, key);
  return typeof found === "number" ? found : undefined;
}

export function classifyAiError(err: unknown): {
  http_status?: number;
  error_type: string;
  error_message: string;
} {
  const cause = prop(err, "cause");
  const raw =
    prop(err, "responseBody") ??
    prop(cause, "responseBody") ??
    prop(prop(prop(err, "data"), "error"), "message") ??
    prop(err, "message") ??
    String(err);
  const message =
    typeof raw === "string"
      ? raw.slice(0, 1000)
      : (JSON.stringify(raw) ?? String(raw)).slice(0, 1000);
  const status: number | undefined =
    numberProp(err, "statusCode") ??
    numberProp(err, "status") ??
    numberProp(prop(err, "response"), "status") ??
    numberProp(cause, "statusCode") ??
    undefined;

  let type = "unknown";
  const code = prop(err, "code");
  const name = String(prop(err, "name") ?? "").toLowerCase();
  const msgLower = String(message).toLowerCase();

  if (name.includes("abort") || msgLower.includes("timeout") || msgLower.includes("timed out")) {
    type = "timeout";
  } else if (
    code === "ECONNRESET" ||
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED" ||
    msgLower.includes("network") ||
    msgLower.includes("fetch failed")
  ) {
    type = "network";
  } else if (
    status === 401 ||
    status === 403 ||
    msgLower.includes("unauthorized") ||
    msgLower.includes("api key")
  ) {
    type = "auth";
  } else if (status === 429 || msgLower.includes("rate limit")) {
    type = "rate_limit";
  } else if (status === 402 || msgLower.includes("credit") || msgLower.includes("insufficient")) {
    type = "credit";
  } else if (status === 400 || msgLower.includes("invalid") || msgLower.includes("validation")) {
    type = "validation";
  } else if (typeof status === "number" && status >= 500) {
    type = "upstream";
  }

  return { http_status: status, error_type: type, error_message: message };
}

export async function logAiEvent(input: AiLogInput): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("ai_provider_logs").insert({
      provider: input.provider,
      model: input.model ?? null,
      endpoint: input.endpoint,
      trace_id: input.trace_id,
      status: input.status,
      http_status: input.http_status ?? null,
      error_type: input.error_type ?? null,
      error_message: input.error_message ?? null,
      duration_ms: input.duration_ms ?? null,
      user_id: input.user_id ?? null,
      ip: input.ip ?? null,
      extra: input.extra ?? null,
    });
    // O insert do Supabase não lança: sem checar, falha de log sumia.
    if (error) {
      console.error("[ai-logs] failed to persist log", {
        endpoint: input.endpoint,
        trace_id: input.trace_id,
        message: error.message,
        code: error.code,
      });
    }
  } catch (e) {
    // Nunca deixar log de erro quebrar a resposta principal.
    console.error("[ai-logs] failed to persist log", e);
  }
}

export function newTraceId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `t-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
