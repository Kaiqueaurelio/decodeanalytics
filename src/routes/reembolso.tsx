import { createFileRoute } from "@tanstack/react-router";
import { StoreShell } from "@/components/storefront/StoreShell";
import { STORE_CONTACT } from "@/components/storefront/tokens";
import { useWaLink } from "@/hooks/useCompanyInfo";

export const Route = createFileRoute("/reembolso")({
  component: ReembolsoPage,
  head: () => ({
    meta: [
      { title: "Política de Reembolso e Cancelamento — Decode Analytics" },
      {
        name: "description",
        content:
          "Regras de trocas, cancelamentos e reembolsos da Decode Analytics conforme o Código de Defesa do Consumidor.",
      },
    ],
  }),
});

function ReembolsoPage() {
  const waLink = useWaLink();

  return (
    <StoreShell>
      <article className="mx-auto max-w-3xl px-4 py-10 text-slate-200">
        <h1 className="text-3xl font-extrabold tracking-tight text-white">
          Política de Reembolso, Trocas e Cancelamentos
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Em respeito ao Código de Defesa do Consumidor (Lei nº 8.078/1990).
        </p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-300">
          <section>
            <h2 className="text-lg font-bold text-white">1. Direito de Arrependimento</h2>
            <p className="mt-2">
              Para contratações realizadas à distância, o consumidor pode solicitar cancelamento em
              até 7 (sete) dias corridos a contar da contratação ou recebimento do produto,
              observadas as particularidades de itens personalizados já produzidos sob encomenda.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">2. Defeitos ou Divergências</h2>
            <p className="mt-2">
              Caso haja falha de impressão, avaria no transporte ou divergência em relação à arte
              aprovada, realizamos reimpressão, reparo ou reembolso integral após análise técnica.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white">3. Como Solicitar</h2>
            <p className="mt-2">
              Informe o número do pedido ou ordem de serviço pelo e-mail{" "}
              <a href={`mailto:${STORE_CONTACT.email}`} className="underline text-[#22D3EE]">
                {STORE_CONTACT.email}
              </a>{" "}
              ou diretamente pelo nosso atendimento:
            </p>
            <div className="mt-3">
              <a
                href={waLink(
                  "Olá! Gostaria de solicitar informações sobre troca, cancelamento ou reembolso.",
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-xl bg-[#22D3EE]/15 px-4 py-2 text-xs font-semibold text-[#22D3EE] hover:bg-[#22D3EE]/25"
              >
                Falar com o atendimento
              </a>
            </div>
          </section>
        </div>
      </article>
    </StoreShell>
  );
}
