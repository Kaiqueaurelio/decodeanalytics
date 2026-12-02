import { createFileRoute } from "@tanstack/react-router";
import { StoreShell } from "@/components/storefront/StoreShell";
import { openCookiePreferences } from "@/components/CookieConsentBanner";

export const Route = createFileRoute("/cookies")({
  component: CookiesPage,
  head: () => ({
    meta: [
      { title: "Política de Cookies — Decode Analytics" },
      {
        name: "description",
        content:
          "Como utilizamos cookies essenciais, analíticos e publicitários na Decode Analytics.",
      },
    ],
  }),
});

function CookiesPage() {
  return (
    <StoreShell>
      <article className="mx-auto max-w-3xl px-4 py-10 text-slate-200">
        <h1 className="text-3xl font-extrabold tracking-tight text-white">Política de Cookies</h1>
        <p className="mt-2 text-sm text-slate-400">
          Transparência sobre armazenamento local e cookies utilizados nesta aplicação.
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-300">
          <section>
            <h2 className="text-lg font-bold text-white">1. Cookies Essenciais</h2>
            <p className="mt-2">
              Necessários para autenticação, segurança de sessão, carrinho de compras e preferências
              de interface (como tema e estado do menu). Não podem ser desativados por garantirem o
              funcionamento básico do site.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">2. Cookies Analíticos</h2>
            <p className="mt-2">
              Utilizados apenas mediante seu consentimento explícito para compreender métricas
              agregadas de navegação e melhorar a experiência da loja.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">3. Cookies Publicitários</h2>
            <p className="mt-2">
              Utilizados apenas mediante seu consentimento explícito para mensuração de campanhas,
              quando configurados.
            </p>
          </section>

          <div>
            <button
              type="button"
              onClick={openCookiePreferences}
              className="inline-flex items-center rounded-xl bg-gradient-to-r from-[#087CF0] via-[#22D3EE] to-[#7138F5] px-4 py-2.5 text-xs font-bold text-[#080C16] shadow-md transition hover:brightness-110"
            >
              Gerenciar preferências de cookies
            </button>
          </div>
        </div>
      </article>
    </StoreShell>
  );
}
