/**
 * Sugestão por aparelho + interesse por permanência, LGPD-safe.
 *
 * Tudo aqui é puro e roda SÓ no navegador do visitante: nenhum sinal
 * sai do aparelho, nada é enviado a servidor/terceiro, sem
 * fingerprinting e sem identificar a pessoa. São sinais grosseiros
 * que o próprio navegador já expõe para qualquer site renderizar
 * (sistema, mobile/desktop, tela, idioma, fuso, conexão).
 *
 * Localização precisa só entra com consentimento explícito do
 * navegador; a distância é calculada localmente e as coordenadas
 * nunca são guardadas nem transmitidas.
 */

export type DeviceOs = "ios" | "android" | "windows" | "macos" | "linux" | "outro";

export interface DeviceSignals {
  userAgent: string;
  /** navigator.userAgentData?.platform, quando o navegador expõe. */
  platformHint?: string;
  maxTouchPoints?: number;
  screenWidth?: number;
  language?: string;
  timeZone?: string;
  connectionType?: string;
}

export interface DeviceProfile {
  os: DeviceOs;
  formFactor: "celular" | "tablet" | "computador";
  /** Rótulo amigável e honesto: "iPhone", "celular Android", "computador Windows"... */
  label: string;
}

export function detectDevice(signals: DeviceSignals): DeviceProfile {
  const ua = signals.userAgent || "";
  const hint = (signals.platformHint || "").toLowerCase();
  const touch = signals.maxTouchPoints ?? 0;

  let os: DeviceOs = "outro";
  if (/iPhone|iPad|iPod/i.test(ua) || hint === "ios") os = "ios";
  else if (/Android/i.test(ua) || hint === "android") os = "android";
  else if (/Windows/i.test(ua) || hint === "windows") os = "windows";
  else if (/Macintosh|Mac OS X/i.test(ua) || hint === "macos") os = "macos";
  else if (/Linux|X11/i.test(ua) || hint === "linux") os = "linux";
  // iPad moderno se apresenta como Mac com toque: trata como iOS.
  if (os === "macos" && touch > 1) os = "ios";

  const isTablet =
    /iPad|Tablet/i.test(ua) ||
    (os === "android" && !/Mobile/i.test(ua)) ||
    (os === "ios" && touch > 1 && !/iPhone/i.test(ua));
  const isPhone = /iPhone|iPod/i.test(ua) || (os === "android" && /Mobile/i.test(ua));
  const formFactor: DeviceProfile["formFactor"] = isTablet
    ? "tablet"
    : isPhone || ((os === "ios" || os === "android") && (signals.screenWidth ?? 9999) < 820)
      ? "celular"
      : "computador";

  const label =
    os === "ios"
      ? isTablet
        ? "iPad"
        : "iPhone"
      : os === "android"
        ? formFactor === "tablet"
          ? "tablet Android"
          : "celular Android"
        : os === "windows"
          ? "computador Windows"
          : os === "macos"
            ? "Mac"
            : os === "linux"
              ? "computador Linux"
              : formFactor === "celular"
                ? "celular"
                : "computador";

  return { os, formFactor, label };
}

export interface DeviceSuggestion {
  id: string;
  name: string;
  category: string;
  badge: string;
  /** Preço real do catálogo Decode (catalog-seed), nunca inventado. */
  price: number;
  to: string;
  reason: string;
}

/**
 * Produto certo para o aparelho certo, com preços reais do catálogo:
 * iOS R$ 80; Android R$ 35 (com backup R$ 55); Windows R$ 50
 * (com backup R$ 100) e Office R$ 50; celular → caneca R$ 37;
 * computador → criação de sites R$ 95 / design.
 */
export function suggestForDevice(device: DeviceProfile): DeviceSuggestion {
  switch (device.os) {
    case "ios":
      return {
        id: "formatacao-ios",
        name: "Formatação de iOS",
        category: "Manutenção",
        badge: "Para o seu iPhone",
        price: 80,
        to: "/produtos?categoria=Manuten%C3%A7%C3%A3o%20de%20Computadores",
        reason: `Vi que você está no ${device.label}, então separei a formatação de iOS pra deixar ele leve de novo.`,
      };
    case "android":
      return {
        id: "formatacao-android",
        name: "Formatação de Android",
        category: "Manutenção",
        badge: "Para o seu Android",
        price: 35,
        to: "/produtos?categoria=Manuten%C3%A7%C3%A3o%20de%20Computadores",
        reason: `Vi que você está no ${device.label}: formatação Android por R$ 35, ou com backup por R$ 55.`,
      };
    case "windows":
      return {
        id: "formatacao-windows",
        name: "Formatação de computadores e notebooks sem backup",
        category: "Manutenção",
        badge: "Para o seu Windows",
        price: 50,
        to: "/produtos?categoria=Manuten%C3%A7%C3%A3o%20de%20Computadores",
        reason:
          "Vi que você está num computador Windows: formatação por R$ 50 (com backup, R$ 100) e Office 365 por R$ 50.",
      };
    case "macos":
    case "linux":
      return {
        id: "criacao-sites",
        name: "Criação de sites",
        category: "Programação",
        badge: "Para quem trabalha no computador",
        price: 95,
        to: "/produtos?categoria=Programa%C3%A7%C3%A3o",
        reason: `Vi que você está no ${device.label}: que tal um site profissional para o seu negócio?`,
      };
    default:
      return device.formFactor === "computador"
        ? {
            id: "design-redes",
            name: "Design para mídias sociais avulso",
            category: "Design",
            badge: "Destaque da Decode",
            price: 45,
            to: "/produtos?categoria=Design%20Gr%C3%A1fico",
            reason: "Separei um design profissional para as suas redes sociais.",
          }
        : {
            id: "canecas",
            name: "Canecas personalizadas",
            category: "Canecas",
            badge: "Mais procurado",
            price: 37,
            to: "/produtos?categoria=Canecas",
            reason: "Separei nossa caneca personalizada, a mais procurada da loja.",
          };
  }
}

/** Limites anti-spam das sugestões da Ella. */
export const SUGGESTION_LIMITS = {
  /** Tempo parado sobre um produto para virar interesse. */
  dwellMs: 3500,
  /** Espera mínima entre uma sugestão e outra. */
  cooldownMs: 45000,
  /** Máximo de sugestões automáticas por visita. */
  maxPerVisit: 3,
  /** Atraso da primeira sugestão por aparelho. */
  firstDelayMs: 7000,
} as const;

export function canSuggest(input: {
  shownThisVisit: number;
  lastShownAt: number;
  now: number;
  tipsMuted: boolean;
  dismissedForever: boolean;
}): boolean {
  if (input.tipsMuted || input.dismissedForever) return false;
  if (input.shownThisVisit >= SUGGESTION_LIMITS.maxPerVisit) return false;
  if (input.lastShownAt > 0 && input.now - input.lastShownAt < SUGGESTION_LIMITS.cooldownMs)
    return false;
  return true;
}

/**
 * Distância aproximada até a Decode (Carapicuíba/SP), calculada
 * localmente a partir de coordenadas que o visitante autorizou.
 * Retorna só um rótulo grosseiro — coordenada nunca é guardada.
 */
const DECODE_COORDS = { lat: -23.5225, lng: -46.8353 };

export function proximityLabel(lat: number, lng: number): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat - DECODE_COORDS.lat);
  const dLng = toRad(lng - DECODE_COORDS.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(DECODE_COORDS.lat)) * Math.cos(toRad(lat)) * Math.sin(dLng / 2) ** 2;
  const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  if (km <= 8)
    return "Você está pertinho da Decode, em Carapicuíba/SP — dá pra retirar pessoalmente!";
  if (km <= 30) return "Você está na região de Carapicuíba/SP — atendemos você de perto!";
  return "Atendemos você on-line de Carapicuíba/SP, para todo o Brasil.";
}
