import { createFileRoute, Link } from "@tanstack/react-router";
import { StoreShell } from "@/components/storefront/StoreShell";
import { STORE_CONTACT } from "@/components/storefront/tokens";
import { useCompanyInfo } from "@/hooks/useCompanyInfo";

export const Route = createFileRoute("/termos")({
  component: TermosPage,
  head: () => ({
    meta: [
      { title: "Termos de Uso — Decode Analytics" },
      {
        name: "description",
        content: "Termos e condições de uso da plataforma e serviços da Decode Analytics.",
      },
    ],
  }),
});

function TermosPage() {
  const info = useCompanyInfo();

  return (
    <StoreShell>
      <article className="mx-auto max-w-3xl px-4 py-10 text-slate-200">
        <h1 className="text-3xl font-extrabold tracking-tight text-white">Termos de Uso</h1>
        <p className="mt-2 text-sm text-slate-400">
          Condições gerais de acesso e contratação de produtos e serviços da{" "}
          {info.name || "Decode Analytics"}.
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-300">
          <section>
            <h2 className="text-lg font-bold text-white">1. Objeto</h2>
            <p className="mt-2">
              Este site disponibiliza catálogo de produtos gráficos, serviços de design, tecnologia,
              manutenção e canais de solicitação de orçamento e atendimento.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">
              2. Orçamentos, Prazos e Aprovação de Arte
            </h2>
            <p className="mt-2">
              Valores, prazos de produção e especificações técnicas são confirmados na proposta ou
              ordem de serviço. Para materiais personalizados, a produção inicia após aprovação do
              cliente e confirmação de pagamento quando aplicável.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">3. Propriedade Intelectual</h2>
            <p className="mt-2">
              Marca, identidade visual, textos, códigos e ativos digitais exibidos nesta aplicação
              pertencem à {info.name || "Decode Analytics"} ou a seus respectivos titulares, sendo
              vedada a reprodução ou extração automatizada sem autorização.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">4. Contato</h2>
            <p className="mt-2">
              Dúvidas sobre estes Termos podem ser enviadas para{" "}
              <a href={`mailto:${STORE_CONTACT.email}`} className="underline text-[#22D3EE]">
                {STORE_CONTACT.email}
              </a>
              . Consulte também nossa{" "}
              <Link to="/privacidade" className="underline text-[#22D3EE]">
                Política de Privacidade
              </Link>{" "}
              e{" "}
              <Link to="/reembolso" className="underline text-[#22D3EE]">
                Política de Reembolso
              </Link>
              .
            </p>
          </section>
        </div>
      </article>
    </StoreShell>
  );
}
