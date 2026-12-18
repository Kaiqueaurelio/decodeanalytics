// Escopo da Ella (decisão do Kaique): só assuntos da Decode Analytics.
// Fora do escopo, recusa educada sem responder o conteúdo — guarda
// determinística antes do LLM, na Ella pública, admin e sandbox/Testar.

export const ELLA_OUT_OF_SCOPE_RESPONSE =
  "Isso foge do meu escopo aqui na Decode Analytics 💙 Eu ajudo com nossos serviços e catálogo, orçamento, pedidos e suporte da empresa. Quer que eu te mostre um produto, monte um orçamento ou acompanhe um pedido?";

const COMPANY_TERMS = [
  "decode", "ella", "caneca", "camiseta", "produto", "servico", "catalogo",
  "preco", "valor", "orcamento", "pedido", "compra", "comprar", "venda",
  "design", "site", "social media", "instagram", "formatacao", "computador",
  "notebook", "celular", "iphone", "android", "impressao", "cartao", "banner",
  "adesivo", "panfleto", "flyer", "logotipo", "logo", "identidade visual",
  "manutencao", "ssd", "backup", "arte", "personalizad", "sublimacao", "dtf",
  "cliente", "ordem de servico", " os ", "caixa", "cobranca", "pagamento",
  "pix", "estoque", "lembrete", "producao", "entrega", "prazo", "suporte",
  "atendimento", "whatsapp", "empresa", "loja", "grafica", "tecnologia",
  "saldo", "faturamento", "recebivel", "assinatura", "contrato", "cupom",
  "carrinho", "checkout", "treinamento", "aprenda", "lembre que",
];

const GREETING_OR_IDENTITY =
  /^(oi|ola|bom dia|boa tarde|boa noite|tudo bem|quem e voce|o que voce (faz|sabe fazer)|como (voce )?funciona|ajuda|menu)\b/;

function normalize(text: string) {
  return ` ${text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

/** true quando a mensagem é sobre a Decode (ou saudação/identidade dela). */
export function isDecodeScopeMessage(message: string): boolean {
  const text = normalize(message);
  if (GREETING_OR_IDENTITY.test(text.trim())) return true;
  return COMPANY_TERMS.some((term) => text.includes(term));
}
