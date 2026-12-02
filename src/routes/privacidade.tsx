import { createFileRoute, Link } from "@tanstack/react-router";
import { StoreShell } from "@/components/storefront/StoreShell";
import { STORE_CONTACT } from "@/components/storefront/tokens";
import { useCompanyInfo, useWaLink } from "@/hooks/useCompanyInfo";

export const Route = createFileRoute("/privacidade")({
  component: PrivacidadePage,
  head: () => ({
    meta: [
      { title: "Política de Privacidade — Decode Analytics" },
      {
        name: "description",
        content: "Política de Privacidade e proteção de dados (LGPD) da Decode Analytics.",
      },
    ],
  }),
});

function PrivacidadePage() {
  const info = useCompanyInfo();
  const waLink = useWaLink();

  return (
    <StoreShell>
      <article className="mx-auto max-w-3xl px-4 py-10 text-slate-200">
        <h1 className="text-3xl font-extrabold tracking-tight text-white">
          Política de Privacidade
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Em conformidade com a Lei Geral de Proteção de Dados (LGPD — Lei nº 13.709/2018) e o Marco
          Civil da Internet (Lei nº 12.965/2014).
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-300">
          <section>
            <h2 className="text-lg font-bold text-white">1. Controlador dos Dados</h2>
            <p className="mt-2">
              {info.name || "Decode Analytics"} — {STORE_CONTACT.address}, {STORE_CONTACT.city}.
              E-mail de contato:{" "}
              <a href={`mailto:${STORE_CONTACT.email}`} className="underline text-[#22D3EE]">
                {STORE_CONTACT.email}
              </a>
              .
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">2. Dados Coletados e Finalidade</h2>
            <p className="mt-2">
              Aplicamos o princípio da minimização: coletamos apenas os dados estritamente
              necessários para atendimento, emissão de orçamentos, produção de pedidos, cumprimento
              de obrigações fiscais/contratuais e suporte técnico (como nome, telefone/WhatsApp,
              e-mail e informações técnicas do serviço solicitado).
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">3. Compartilhamento e Terceiros</h2>
            <p className="mt-2">
              Não vendemos dados pessoais. Compartilhamentos ocorrem apenas com provedores
              essenciais de infraestrutura (hospedagem, banco de dados e processamento de mensagens
              quando você inicia atendimento), sob obrigações de confidencialidade e segurança.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">4. Retenção e Descarte</h2>
            <p className="mt-2">
              Os dados são mantidos pelo tempo necessário ao cumprimento da finalidade contratada ou
              prazos legais aplicáveis, sendo eliminados ou anonimizados após o término do
              tratamento.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">5. Direitos do Titular (LGPD)</h2>
            <p className="mt-2">
              Você pode solicitar confirmação de tratamento, acesso, correção, portabilidade,
              revogação de consentimento ou eliminação de dados pessoais pelos nossos canais
              oficiais:
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <a
                href={`mailto:${STORE_CONTACT.email}?subject=${encodeURIComponent("Solicitação LGPD — Direitos do Titular")}`}
                className="inline-flex items-center rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                Solicitar por E-mail
              </a>
              <a
                href={waLink("Olá! Gostaria de exercer meus direitos de titular de dados (LGPD).")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-xl bg-[#22D3EE]/15 px-4 py-2 text-xs font-semibold text-[#22D3EE] hover:bg-[#22D3EE]/25"
              >
                Solicitar via WhatsApp
              </a>
              <Link
                to="/cookies"
                className="inline-flex items-center rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Ver Política de Cookies
              </Link>
            </div>
          </section>
        </div>
      </article>
    </StoreShell>
  );
}
