// Catálogo inicial da Decode Analytics (42 itens informados por Kaique).
// price = null significa "sob consulta": o PDV pede o valor na hora da venda.
// A importação só insere o que faltar (por nome normalizado) e nunca
// sobrescreve preço/estado de item já existente.

export interface CatalogSeedItem {
  name: string;
  price: number | null;
  category: string;
  description: string;
  hidden?: boolean;
}

export const DECODE_CATALOG_SEED: CatalogSeedItem[] = [
  {
    name: "Game Dash v_1.0 (Template)",
    price: 35,
    category: "Templates Digitais",
    description: "Template digital Game Dash v_1.0.",
  },
  {
    name: "HackPrompt ChatGPT",
    price: 29.99,
    category: "Templates Digitais",
    description: "Coleção de prompts para ChatGPT.",
  },
  {
    name: "Planejamento social media",
    price: 27.99,
    category: "Social Media",
    description: "Template de planejamento para redes sociais.",
  },
  {
    name: "Planner 2025: administrando sua vida",
    price: 21.99,
    category: "Templates Digitais",
    description: "Planner digital 2025 para organização pessoal.",
  },
  {
    name: "Cards - Advanced (Template)",
    price: 27.9,
    category: "Templates Digitais",
    description: "Template de cards avançado.",
  },
  {
    name: "Planner de estudos",
    price: 30,
    category: "Templates Digitais",
    description: "Planner digital para estudos.",
  },
  {
    name: "Tratamento de pele no Photoshop",
    price: 35,
    category: "Design Gráfico",
    description: "Tratamento de pele em foto no Photoshop.",
  },
  {
    name: "Planner Book (Template)",
    price: 30,
    category: "Templates Digitais",
    description: "Template Planner Book.",
  },
  {
    name: "Registro de hábitos",
    price: 35,
    category: "Templates Digitais",
    description: "Template de registro de hábitos.",
  },
  {
    name: "Mapeamento de Metas e Habit Tracker",
    price: 35,
    category: "Templates Digitais",
    description: "Mapeamento de metas e rastreador de hábitos.",
  },
  {
    name: "Banners acadêmicos",
    price: null,
    category: "Banners",
    description: "Banner acadêmico personalizado. Solicite um orçamento.",
  },
  {
    name: "Trabalhos acadêmicos",
    price: null,
    category: "Design Gráfico",
    description: "Apoio em trabalhos acadêmicos. Solicite um orçamento.",
  },
  {
    name: "Restauração de imagens",
    price: 40,
    category: "Design Gráfico",
    description: "Restauração de fotos e imagens antigas.",
  },
  {
    name: "Remoção de objetos e pessoas",
    price: 55,
    category: "Design Gráfico",
    description: "Remoção de objetos e pessoas de imagens.",
  },
  {
    name: "Remoção de fundo de imagens",
    price: 45,
    category: "Design Gráfico",
    description: "Remoção de fundo de imagens.",
  },
  {
    name: "Panfletos e flyers",
    price: null,
    category: "Panfletos",
    description: "Panfletos e flyers personalizados. Solicite um orçamento.",
  },
  {
    name: "Pacote Office 365 Personal Plus",
    price: 50,
    category: "Programação",
    description: "Pacote Office 365 Personal Plus.",
  },
  {
    name: "Laminação e plastificação",
    price: null,
    category: "Laminação e Plastificação",
    description: "Laminação e plastificação de materiais. Solicite um orçamento.",
  },
  {
    name: "Grandes tiragens de cartazes e panfletos",
    price: null,
    category: "Cartazes",
    description: "Produção em grandes tiragens. Solicite um orçamento.",
  },
  {
    name: "Gestão de mídias sociais",
    price: 170,
    category: "Social Media",
    description: "Gestão mensal de mídias sociais.",
  },
  {
    name: "Formatação de computadores e notebooks sem backup",
    price: 50,
    category: "Manutenção de Computadores",
    description: "Formatação sem backup dos arquivos.",
  },
  {
    name: "Encadernação de TCC e trabalhos acadêmicos",
    price: null,
    category: "Encadernação",
    description: "Encadernação de TCC e trabalhos acadêmicos. Solicite um orçamento.",
  },
  {
    name: "Edição de vídeos",
    price: 60,
    category: "Design Gráfico",
    description: "Edição de vídeos.",
  },
  {
    name: "Formatação de Android com backup",
    price: 55,
    category: "Manutenção de Computadores",
    description: "Formatação de celular Android com backup.",
  },
  {
    name: "Formatação de iOS",
    price: 80,
    category: "Manutenção de Computadores",
    description: "Formatação de iPhone/iOS.",
  },
  {
    name: "Formatação de Android",
    price: 35,
    category: "Manutenção de Computadores",
    description: "Formatação de celular Android.",
  },
  {
    name: "Formatação de computadores e notebooks com backup",
    price: 100,
    category: "Manutenção de Computadores",
    description: "Formatação com backup dos arquivos.",
  },
  {
    name: "Edição de áudio",
    price: 35,
    category: "Design Gráfico",
    description: "Edição de áudio.",
  },
  {
    name: "Design para redes sociais mensal",
    price: 180,
    category: "Social Media",
    description: "Design mensal para redes sociais.",
  },
  {
    name: "Design para mídias sociais avulso",
    price: 45,
    category: "Social Media",
    description: "Design avulso para mídias sociais.",
  },
  {
    name: "Criação de apps",
    price: 150,
    category: "Programação",
    description: "Criação de aplicativos.",
  },
  {
    name: "Criação de identidade visual",
    price: 120,
    category: "Design Gráfico",
    description: "Criação de identidade visual completa.",
  },
  {
    name: "Criação de sites",
    price: 95,
    category: "Programação",
    description: "Criação de sites.",
  },
  {
    name: "Cartões de visitas personalizados",
    price: 60,
    category: "Cartões",
    description: "Cartões de visita personalizados.",
  },
  {
    name: "Adesivos personalizados",
    price: null,
    category: "Adesivos",
    description: "Adesivos personalizados. Solicite um orçamento.",
  },
  {
    name: "Convites personalizados",
    price: null,
    category: "Convites",
    description: "Convites personalizados. Solicite um orçamento.",
  },
  {
    name: "Copos térmicos personalizados",
    price: null,
    category: "Copos Térmicos",
    description: "Copos térmicos personalizados. Solicite um orçamento.",
  },
  {
    name: "Cobertura de eventos e festas",
    price: 320,
    category: "Eventos",
    description: "Cobertura de eventos e festas.",
    hidden: true,
  },
  {
    name: "Canecas personalizadas",
    price: 37,
    category: "Canecas",
    description: "Caneca personalizada com sua arte.",
  },
  {
    name: "Caderno de estudos",
    price: 10,
    category: "Templates Digitais",
    description: "Caderno de estudos.",
  },
  {
    name: "Animamos suas fotos antigas",
    price: 65,
    category: "Design Gráfico",
    description: "Animação de fotos antigas.",
  },
  {
    name: "Camisetas personalizadas",
    price: 45,
    category: "Camisetas",
    description: "Camiseta personalizada.",
  },
];

export function normalizeCatalogName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function catalogSlug(name: string): string {
  return normalizeCatalogName(name).replace(/\s+/g, "-");
}

/** Itens do seed que ainda não existem no catálogo (comparação por nome normalizado). */
export function missingCatalogItems(existingNames: string[]): CatalogSeedItem[] {
  const existing = new Set(existingNames.map(normalizeCatalogName));
  return DECODE_CATALOG_SEED.filter((item) => !existing.has(normalizeCatalogName(item.name)));
}
