import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async () => {
        const aiConfigured = Boolean(
          process.env.NVIDIA_API_KEY ||
            process.env.GEMINI_API_KEY ||
            process.env.LOVABLE_API_KEY,
        );
        const supabaseConfigured = Boolean(
          process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY,
        );

        const ok = supabaseConfigured;
        return new Response(
          JSON.stringify({
            status: ok ? "ok" : "degraded",
            timestamp: new Date().toISOString(),
            checks: {
              app: "up",
              supabaseConfigured,
              aiConfigured,
            },
          }),
          {
            status: ok ? 200 : 503,
            headers: {
              "content-type": "application/json; charset=utf-8",
              "cache-control": "private, no-store, max-age=0",
            },
          },
        );
      },
    },
  },
});
