// Fallback determinístico da Ella pública: se o LLM falhar (timeout, quota,
// modelo fora do ar), a pergunta de preço/produto ainda é respondida com o
// catálogo real do banco — nunca "tive um probleminha" para preço de caneca.

export interface CatalogFallbackProduct {
  name: string;
  category?: string | null;
  slug?: string | null;
  base_price?: number | string | null;
  short_description?: string | null;
}

const STOPWORDS = new Set([
  "qual",
  "quais",
  "quanto",
  "quanta",
  "custa",
  "custo",
  "preco",
  "valor",
  "voces",
  "voce",
  "tem",
  "faz",
  "fazem",
  "vende",
  "vendem",
  "quero",
  "preciso",
  "gostaria",
  "saber",
  "sobre",
  "para",
  "pra",
  "com",
  "sem",
  "uma",
  "umas",
  "uns",
  "dos",
  "das",
  "que",
  "como",
  "onde",
  "quando",
  "ola",
  "oi",
  "bom",
  "dia",
  "boa",
  "tarde",
  "noite",
  "obrigado",
  "obrigada",
  "tudo",
  "bem",
  "meu",
  "minha",
  "seu",
  "sua",
  "esse",
  "essa",
  "isso",
  "aqui",
  "ai",
]);

export function normalizeCatalogText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function catalogKeywords(message: string): string[] {
  return normalizeCatalogText(message)
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word))
    .slice(0, 6);
}

/** Pontua produtos do catálogo contra a pergunta; só retorna matches reais. */
export function matchCatalogProducts(
  message: string,
  products: CatalogFallbackProduct[],
  limit = 4,
): CatalogFallbackProduct[] {
  const keywords = catalogKeywords(message);
  if (!keywords.length) return [];
  const scored = products
    .map((product) => {
      const name = normalizeCatalogText(product.name ?? "");
      const haystack = normalizeCatalogText(
        `${product.name ?? ""} ${product.category ?? ""} ${product.short_description ?? ""}`,
      );
      let score = 0;
      for (const keyword of keywords) {
        // Singular/plural simples: "canecas" casa com "caneca".
        const stem = keyword.endsWith("s") ? keyword.slice(0, -1) : keyword;
        if (name.includes(stem)) score += 3;
        else if (haystack.includes(stem)) score += 1;
      }
      return { product, score };
    })
    .filter((row) => row.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.product.name.length - b.product.name.length ||
        a.product.name.localeCompare(b.product.name),
    );
  return scored.slice(0, limit).map((row) => row.product);
}

export function formatCatalogFallbackAnswer(
  products: CatalogFallbackProduct[],
  showPrices: boolean,
): string | null {
  if (!products.length) return null;
  const lines = products.map((product) => {
    const price = Number(product.base_price);
    const priceText =
      showPrices && Number.isFinite(price) && price > 0
        ? price.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
        : "sob consulta";
    const link = product.slug ? ` — /produto/${product.slug}` : "";
    return `• ${product.name}: ${priceText}${link}`;
  });
  return [
    "Encontrei no catálogo da Decode:",
    ...lines,
    "Quer pedir orçamento de algum deles? É só tocar em Orçamento no site ou chamar no WhatsApp 💙",
  ].join("\n");
}
