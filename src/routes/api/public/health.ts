import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async () => {
        const aiConfigured = Boolean(
          process.env.NVIDIA_API_KEY || process.env.GEMINI_API_KEY || process.env.LOVABLE_API_KEY,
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
              sumupConfigured: Boolean(process.env.SUMUP_API_KEY),
              stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
              billingWebhookConfigured: Boolean(process.env.BILLING_WEBHOOK_SECRET),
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
