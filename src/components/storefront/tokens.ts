// Shared utility tokens for storefront components. Keep all visual values
// driven by CSS variables defined in src/styles.css so the admin theme
// stays untouched.

export const STORE_CATEGORIES = [
  { slug: "todos", label: "Todos os produtos" },
  { slug: "Cartões", label: "Cartões de visita" },
  { slug: "Panfletos", label: "Panfletos" },
  { slug: "Adesivos", label: "Adesivos" },
  { slug: "Canecas", label: "Canecas" },
  { slug: "Camisetas", label: "Camisetas" },
  { slug: "Brindes", label: "Brindes" },
  { slug: "Banners", label: "Banners" },
  { slug: "Embalagens", label: "Embalagens" },
  { slug: "Plotagem", label: "Plotagem" },
  { slug: "Encadernação", label: "Encadernação" },
  { slug: "Laminação e Plastificação", label: "Laminação" },
  { slug: "Cartazes", label: "Cartazes" },
  { slug: "Convites", label: "Convites" },
  { slug: "Copos Térmicos", label: "Copos térmicos" },
  { slug: "Manutenção de Computadores", label: "Manutenção de PC" },
  { slug: "Social Media", label: "Social Media" },
  { slug: "Design Gráfico", label: "Design Gráfico" },
  { slug: "Programação", label: "Programação" },
] as const;

function categoryKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/&/g, " e ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

// Apelidos que já circularam em links/botões e precisam cair na categoria
// canônica do banco — sem isso o filtro público retorna vazio.
const CATEGORY_ALIASES: Record<string, string> = {
  manutencao: "Manutenção de Computadores",
  "manutencao de pc": "Manutenção de Computadores",
  "manutencao de pcs": "Manutenção de Computadores",
  "manutencao de computador": "Manutenção de Computadores",
  informatica: "Manutenção de Computadores",
  "informatica e ti": "Manutenção de Computadores",
  "suporte tecnico": "Manutenção de Computadores",
  "assistencia tecnica": "Manutenção de Computadores",
  cartao: "Cartões",
  "cartoes de visita": "Cartões",
  "cartao de visita": "Cartões",
  folhetos: "Panfletos",
  "folhetos e panfletos": "Panfletos",
  etiquetas: "Adesivos",
  "adesivos e etiquetas": "Adesivos",
  faixas: "Banners",
  "banners e faixas": "Banners",
  laminacao: "Laminação e Plastificação",
  "copos termicos": "Copos Térmicos",
};

/** Canonicalize known categories while preserving custom category names. */
export function normalizeStoreCategory(value: string) {
  const clean = value.trim().replace(/\s+/g, " ");
  const key = categoryKey(clean);
  const alias = CATEGORY_ALIASES[key];
  if (alias) return alias;
  const known = STORE_CATEGORIES.find(
    (category) =>
      category.slug !== "todos" &&
      (categoryKey(category.slug) === key || categoryKey(category.label) === key),
  );
  return known?.slug ?? clean;
}

/**
 * Filtro da vitrine: compara categoria do produto e seleção já
 * normalizadas (acento/caixa/apelido não podem esvaziar a lista).
 */
export function matchesStoreCategory(
  productCategory: string | null | undefined,
  selected: string | null | undefined,
) {
  const wanted = normalizeStoreCategory(selected ?? "todos");
  if (!selected || categoryKey(wanted) === "todos") return true;
  if (!productCategory) return false;
  return normalizeStoreCategory(productCategory) === wanted;
}

export const WHATSAPP_NUMBER = "5511939222885";

export const STORE_CONTACT = {
  phone: "+55 11 93922-2885",
  whatsapp: WHATSAPP_NUMBER,
  email: "contato@decodemail.linkpc.net",
  address: "Estrada do Cabreúva, 703 — Vila Santa Lúcia",
  city: "Carapicuíba — SP, CEP 06321-001",
  hours: [
    { day: "Domingo", time: "Fechado" },
    { day: "Segunda-feira", time: "08:00 – 22:00" },
    { day: "Terça-feira", time: "08:00 – 22:00" },
    { day: "Quarta-feira", time: "08:00 – 22:00" },
    { day: "Quinta-feira", time: "08:00 – 22:00" },
    { day: "Sexta-feira", time: "08:00 – 22:00" },
    { day: "Sábado", time: "09:00 – 16:00" },
  ],
  mapsUrl:
    "https://www.google.com/maps/search/?api=1&query=Estrada+do+Cabre%C3%BAva+703+Vila+Santa+L%C3%BAcia+Carapicu%C3%ADba+SP",
};

export function waLink(message: string) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function brl(value: number | string | null | undefined) {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export const INSTAGRAM_ACCOUNTS = [
  { handle: "@decode.analytics", url: "https://instagram.com/decode.analytics" },
  { handle: "@kaiqueaurelio.ai", url: "https://instagram.com/kaiqueaurelio.ai" },
] as const;
