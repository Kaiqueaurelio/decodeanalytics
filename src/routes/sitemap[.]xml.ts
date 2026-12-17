import { createFileRoute } from "@tanstack/react-router";

interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const baseUrl = (process.env.PUBLIC_SITE_URL || new URL(request.url).origin).replace(
          /\/+$/,
          "",
        );
        const entries: SitemapEntry[] = [
          { path: "/", changefreq: "weekly", priority: "1.0" },
          { path: "/produtos", changefreq: "daily", priority: "0.9" },
          { path: "/orcamento", changefreq: "monthly", priority: "0.7" },
          { path: "/assistente", changefreq: "monthly", priority: "0.5" },
          { path: "/privacidade", changefreq: "yearly", priority: "0.3" },
          { path: "/termos", changefreq: "yearly", priority: "0.3" },
        ];
        try {
          const supaUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
          const supaKey =
            process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
          if (supaUrl && supaKey) {
            const res = await fetch(
              `${supaUrl}/rest/v1/services?select=slug&active=eq.true&slug=not.is.null&limit=500`,
              { headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` } },
            );
            if (res.ok) {
              const rows = (await res.json()) as Array<{ slug?: string }>;
              for (const r of rows)
                if (r.slug)
                  entries.push({
                    path: `/produto/${encodeURIComponent(r.slug)}`,
                    changefreq: "weekly",
                    priority: "0.6",
                  });
            }
          }
        } catch {
          /* sitemap estatico continua valido */
        }

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${baseUrl}${e.path}</loc>`,
            e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n"),
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
