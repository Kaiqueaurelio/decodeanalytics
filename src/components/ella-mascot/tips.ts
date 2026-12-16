import canecasImg from "@/assets/products/canecas.jpg";
import cartoesImg from "@/assets/products/cartoes.jpg";
import adesivosImg from "@/assets/products/adesivos.jpg";
import bannersImg from "@/assets/products/banners.jpg";

export type MascotPose =
  | "idle"
  | "walk"
  | "walk2"
  | "run"
  | "jump"
  | "falling"
  | "crouch"
  | "wave"
  | "present"
  | "think"
  | "celebrate"
  | "scared"
  | "neutral"
  | "profile"
  | "back"
  | "invite"
  | "heart"
  | "point"
  // Repertório da animação das 32 poses (quadros-chave do vídeo do
  // mirante, recortados com fundo transparente, nunca espelhados).
  | "smile"
  | "laugh"
  | "bored"
  | "perfume"
  | "kiss"
  | "ok"
  | "thumbs"
  | "call"
  | "dance"
  | "spin"
  | "armsup"
  | "sitting"
  | "kneeling"
  | "dizzy"
  | "recovery"
  | "impact"
  | "farewell";

export interface MascotProductCard {
  id: string;
  name: string;
  category: string;
  badge: string;
  image: string;
  to: string;
}

export const POPULAR_MASCOT_PRODUCTS: MascotProductCard[] = [
  {
    id: "canecas",
    name: "Canecas Personalizadas",
    category: "Canecas",
    badge: "Mais procurado",
    image: canecasImg,
    to: "/produtos?categoria=Canecas",
  },
  {
    id: "cartoes",
    name: "Cartões de Visita",
    category: "Cartões",
    badge: "Top vendas",
    image: cartoesImg,
    to: "/produtos?categoria=Cart%C3%B5es",
  },
  {
    id: "adesivos",
    name: "Adesivos & Rótulos",
    category: "Adesivos",
    badge: "Em alta",
    image: adesivosImg,
    to: "/produtos?categoria=Adesivos",
  },
  {
    id: "banners",
    name: "Banners & Lonas",
    category: "Banners",
    badge: "Destaque",
    image: bannersImg,
    to: "/produtos?categoria=Banners",
  },
];

export type MascotMood = "happy" | "wink" | "celebrate" | "thinking" | "surprised" | "annoyed";

/**
 * Fotos oficiais do mascote: Ella de vestido azul em várias poses
 * (recortes transparentes, SVG com WebP embutido, servidos de /public),
 * geradas a partir da foto escolhida pelo Kaique preservando rosto,
 * cabelo, vestido e sandálias — nunca espelhadas. Cada estado da
 * animação tem pose própria; o corpo inteiro se move com a física.
 */
export const ELLA_MASCOT_SRC = "/ella/ella-azul.svg";
/** Recorte do rosto da mesma foto, para selinho e avatar do balão. */
export const ELLA_FACE_SRC = "/ella/ella-azul-rosto.svg";

export const MASCOT_POSE_SRC: Record<MascotPose, string> = {
  idle: ELLA_MASCOT_SRC,
  walk: "/ella/ella-azul-walk.svg",
  walk2: "/ella/ella-azul-walk2.svg",
  run: "/ella/ella-azul-run.svg",
  jump: "/ella/ella-azul-jump.svg",
  falling: "/ella/ella-azul-falling.svg",
  crouch: "/ella/ella-azul-crouch.svg",
  wave: "/ella/ella-azul-wave.svg",
  present: "/ella/ella-azul-present.svg",
  think: "/ella/ella-azul-think.svg",
  celebrate: "/ella/ella-azul-celebrate.svg",
  scared: "/ella/ella-azul-scared.svg",
  // Poses do storyboard de 16 quadros que o Kaique mandou como base.
  neutral: "/ella/ella-azul-neutral.svg",
  profile: "/ella/ella-azul-profile.svg",
  back: "/ella/ella-azul-back.svg",
  invite: "/ella/ella-azul-invite.svg",
  heart: "/ella/ella-azul-heart.svg",
  point: "/ella/ella-azul-point.svg",
  smile: "/ella/ella-azul-smile.svg",
  laugh: "/ella/ella-azul-laugh.svg",
  bored: "/ella/ella-azul-bored.svg",
  perfume: "/ella/ella-azul-perfume.svg",
  kiss: "/ella/ella-azul-kiss.svg",
  ok: "/ella/ella-azul-ok.svg",
  thumbs: "/ella/ella-azul-thumbs.svg",
  call: "/ella/ella-azul-call.svg",
  dance: "/ella/ella-azul-dance.svg",
  spin: "/ella/ella-azul-spin.svg",
  armsup: "/ella/ella-azul-armsup.svg",
  sitting: "/ella/ella-azul-sitting.svg",
  kneeling: "/ella/ella-azul-kneeling.svg",
  dizzy: "/ella/ella-azul-dizzy.svg",
  recovery: "/ella/ella-azul-recovery.svg",
  impact: "/ella/ella-azul-impact.svg",
  farewell: "/ella/ella-azul-farewell.svg",
};

/**
 * Poses essenciais (primeira pintura, boas-vindas, arrasto e voo):
 * pré-carregadas logo após montar. O repertório idle inteiro só entra
 * depois, em idle do navegador e nunca em conexão lenta/economia de
 * dados — no celular ninguém baixa 30 fotos para ver a primeira.
 */
export const MASCOT_ESSENTIAL_POSES: MascotPose[] = [
  "idle",
  "wave",
  "scared",
  "jump",
  "falling",
  "walk",
  "walk2",
];

export const MASCOT_MOOD_SRC: Record<MascotMood, string> = {
  happy: ELLA_FACE_SRC,
  wink: ELLA_FACE_SRC,
  celebrate: ELLA_FACE_SRC,
  thinking: ELLA_FACE_SRC,
  surprised: ELLA_FACE_SRC,
  annoyed: ELLA_FACE_SRC,
};

export interface MascotMessage {
  id: string;
  text: string;
  mood: MascotMood;
  pose?: MascotPose;
  showActions?: boolean;
}

const PUBLIC_GENERAL_TIPS: Omit<MascotMessage, "id">[] = [
  {
    text: "⚡ Precisando de cartões, banners, canecas ou site sob medida? Posso te ajudar a escolher!",
    mood: "happy",
    pose: "present",
    showActions: true,
  },
  {
    text: "💡 Sabia que você pode arrastar minha bonequinha para qualquer canto da tela?",
    mood: "wink",
    pose: "walk",
    showActions: true,
  },
  {
    text: "🎨 Quer enviar sua arte ou tirar dúvida sobre acabamentos e prazos? É só me chamar!",
    mood: "celebrate",
    pose: "jump",
    showActions: true,
  },
  {
    text: "✨ Quer comparar materiais ou pedir um orçamento personalizado sem compromisso?",
    mood: "thinking",
    pose: "idle",
    showActions: true,
  },
];

const PUBLIC_ROUTE_TIPS: Array<{
  match: (path: string) => boolean;
  tip: Omit<MascotMessage, "id">;
}> = [
  {
    match: (path) => path.startsWith("/produtos"),
    tip: {
      text: "🛍️ Quer ajuda para comparar itens ou saber qual material combina mais com sua marca?",
      mood: "thinking",
      pose: "walk",
      showActions: true,
    },
  },
  {
    match: (path) => path.startsWith("/produto/"),
    tip: {
      text: "✨ Gostou desse produto? Posso tirar dúvidas sobre personalização, envio de arte e prazo!",
      mood: "happy",
      pose: "idle",
      showActions: true,
    },
  },
  {
    match: (path) => path.startsWith("/carrinho"),
    tip: {
      text: "🛒 Falta pouco! Quer confirmar detalhes do pedido ou entrega antes de finalizar?",
      mood: "celebrate",
      pose: "jump",
      showActions: true,
    },
  },
  {
    match: (path) => path.startsWith("/orcamento"),
    tip: {
      text: "📋 Se quiser agilizar seu orçamento, me conte a ideia que eu organizo os detalhes com você!",
      mood: "wink",
      pose: "idle",
      showActions: true,
    },
  },
];

const STAFF_GENERAL_TIPS: Omit<MascotMessage, "id">[] = [
  {
    text: "⚡ Estou pronta! Posso consultar clientes, OS, cobranças e indicadores em segundos.",
    mood: "happy",
    pose: "idle",
    showActions: true,
  },
  {
    text: "📊 Quer um panorama rápido do dia — OS em produção, pendências e faturamento?",
    mood: "thinking",
    pose: "walk",
    showActions: true,
  },
  {
    text: "💡 Dica rápida: você pode me arrastar pela tela se eu estiver na frente de algum botão!",
    mood: "wink",
    pose: "idle",
    showActions: true,
  },
];

const STAFF_ROUTE_TIPS: Array<{
  match: (path: string) => boolean;
  tip: Omit<MascotMessage, "id">;
}> = [
  {
    match: (path) => path.startsWith("/orders") || path.startsWith("/production"),
    tip: {
      text: "🛠️ Posso listar OS próximas do prazo, atualizar você sobre produção ou abrir uma nova ordem!",
      mood: "celebrate",
      pose: "walk",
      showActions: true,
    },
  },
  {
    match: (path) =>
      path.startsWith("/pdv") || path.startsWith("/cash") || path.startsWith("/receivables"),
    tip: {
      text: "💰 Quer consultar cobranças pendentes, recebimentos do mês ou fechamento do caixa?",
      mood: "thinking",
      pose: "idle",
      showActions: true,
    },
  },
  {
    match: (path) =>
      path.startsWith("/catalog-admin") ||
      path.startsWith("/services") ||
      path.startsWith("/inventory"),
    tip: {
      text: "📦 Precisa checar preços do catálogo ou itens de estoque com quantidade baixa?",
      mood: "happy",
      pose: "idle",
      showActions: true,
    },
  },
];

export const DRAG_QUIPS: Omit<MascotMessage, "id">[] = [
  { text: "Uoou! Me põe no chão! 😱", mood: "surprised", pose: "scared", showActions: false },
  { text: "Tô voandooo! 🚀", mood: "celebrate", pose: "jump", showActions: false },
  { text: "Ei, olha a turbulência! 😅", mood: "surprised", pose: "run", showActions: false },
  { text: "Opa! Passeio aéreo pela tela! ✨", mood: "wink", pose: "jump", showActions: false },
];

export const SHAKE_QUIPS: Omit<MascotMessage, "id">[] = [
  { text: "Minha coluna! Devagarinho! 😵", mood: "annoyed", pose: "dizzy", showActions: false },
  { text: "Ei! Assim eu fico tonta! 😠", mood: "annoyed", pose: "dizzy", showActions: false },
];

export const LAND_QUIPS: Omit<MascotMessage, "id">[] = [
  { text: "Ufa! Aterrissagem perfeita 😎", mood: "wink", pose: "crouch", showActions: false },
  {
    text: "Prontinho! Firme no chão de novo 😉",
    mood: "happy",
    pose: "thumbs",
    showActions: false,
  },
  { text: "Gostei desse cantinho! ✨", mood: "celebrate", pose: "ok", showActions: false },
];

/** Frases da brincadeira de arrastar/arremessar (estilo do vídeo de referência). */
export const GRAB_QUIP: Omit<MascotMessage, "id"> = {
  text: "Cuidado comigo!",
  mood: "surprised",
  pose: "scared",
  showActions: false,
};

export const FLYING_QUIP: Omit<MascotMessage, "id"> = {
  text: "Tô voandooo! 🚀",
  mood: "celebrate",
  pose: "jump",
  showActions: false,
};

export const THROW_AGAIN_QUIP: Omit<MascotMessage, "id"> = {
  text: "De novo! 😆",
  mood: "celebrate",
  pose: "jump",
  showActions: false,
};

export const IMPACT_QUIP: Omit<MascotMessage, "id"> = {
  text: "Minha coluna de pixels... 😵",
  mood: "annoyed",
  pose: "impact",
  showActions: false,
};

export const PERFECT_LAND_QUIP: Omit<MascotMessage, "id"> = {
  text: "Ufa! Aterrissagem perfeita 😎",
  mood: "wink",
  pose: "thumbs",
  showActions: false,
};

export const HELD_HIGH_QUIP: Omit<MascotMessage, "id"> = {
  text: "Uoou! Me põe no chão! 😱",
  mood: "surprised",
  pose: "jump",
  showActions: false,
};

export const TAP_QUIPS: Omit<MascotMessage, "id">[] = [
  { text: "Oi! Precisa de ajuda por aqui? 😊", mood: "happy", pose: "wave", showActions: true },
  { text: "Tô on-line e pronta para responder! ⚡", mood: "wink", pose: "walk", showActions: true },
  {
    text: "Quer conversar comigo no chat agora?",
    mood: "celebrate",
    pose: "jump",
    showActions: true,
  },
];

export function getContextualTips(
  audience: "public" | "staff",
  pathname: string,
): Omit<MascotMessage, "id">[] {
  const routeSpecific = (audience === "staff" ? STAFF_ROUTE_TIPS : PUBLIC_ROUTE_TIPS)
    .filter((entry) => entry.match(pathname))
    .map((entry) => entry.tip);
  const base = audience === "staff" ? STAFF_GENERAL_TIPS : PUBLIC_GENERAL_TIPS;
  return [...routeSpecific, ...base];
}
