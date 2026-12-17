import { createFileRoute } from "@tanstack/react-router";

// Health check da IA da Ella: só NVIDIA (chave separada deste app).
// 200 quando NVIDIA_API_KEY está configurada; 503 quando não está.
// Não faz chamada ao modelo e não expõe a chave.
function aiHealthResponse() {
  const configured = Boolean(process.env.NVIDIA_API_KEY?.trim());
  return new Response(null, {
    status: configured ? 200 : 503,
    headers: { "cache-control": "no-store", "x-ai-gateway": configured ? "nvidia" : "none" },
  });
}

export const Route = createFileRoute("/api/public/ai-health")({
  server: { handlers: { GET: async () => aiHealthResponse(), HEAD: async () => aiHealthResponse() } },
});
