import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STORE_CONTACT, WHATSAPP_NUMBER } from "@/components/storefront/tokens";
import { storedReferral, withReferral } from "@/lib/referral";
import { normalizeBrazilWhatsApp } from "@/lib/whatsapp";

export interface CompanyInfo {
  name: string;
  logoUrl: string | null;
  brandBackground: string;
  brandPrimary: string;
  brandSecondary: string;
  brandAccent: string;
  whatsappDigits: string; // ex: 5511972235342
  whatsappDisplay: string; // ex: +55 11 97223-5342
  instagram: string | null; // ex: @decodeanalytics
  instagramUrl: string | null;
  address: string;
  email: string;
  mapsUrl: string;
  hours: { day: string; time: string }[];
  showPrices: boolean;
  christmasMode: boolean;
  // Landing page dynamic texts
  heroTitle: string;
  heroSubtitle: string;
  heroCtaPrimary: string;
  heroCtaSecondary: string;
  bentoKicker: string;
  bentoTitle: string;
  bentoDescription: string;
  howItWorksTitle: string;
  contactTitle: string;
  contactDescription: string;
}

// Número salvo em Configurações pode vir sem DDI ("(11) 93922-2885"):
// o wa.me exige 55+DDD+número, então normaliza sempre na leitura.

function formatBrPhone(digits: string) {
  const d = digits.startsWith("55") ? digits : `55${digits}`;
  if (d.length < 12) return `+${d}`;
  const country = d.slice(0, 2);
  const area = d.slice(2, 4);
  const rest = d.slice(4);
  const first = rest.slice(0, rest.length - 4);
  const last = rest.slice(-4);
  return `+${country} ${area} ${first}-${last}`;
}

function normalizeInstagram(v?: string | null) {
  if (!v) return { handle: null as string | null, url: null as string | null };
  const handle = v.trim().startsWith("@") ? v.trim() : `@${v.trim()}`;
  const user = handle.replace(/^@/, "");
  return { handle, url: `https://instagram.com/${user}` };
}

export function useCompanyInfo(): CompanyInfo {
  const { data } = useQuery({
    queryKey: ["company_settings", "public"],
    queryFn: async () => {
      // Visitante anônimo NÃO lê company_settings (RLS só equipe) — sem a
      // view pública, whatsapp/show_prices caíam no padrão e o interruptor
      // "Exibir preços" não valia para a vitrine. A view expõe só campos
      // seguros (nunca pix_key/documento). Fallback para a tabela cobre
      // banco ainda sem a view (sessão da equipe lê direto).
      const columns = `
          name, logo_url, whatsapp, instagram, address, show_prices, christmas_mode,
          brand_background, brand_primary, brand_secondary, brand_accent,
          hero_title, hero_subtitle, hero_cta_primary, hero_cta_secondary,
          bento_kicker, bento_title, bento_description,
          how_it_works_title, contact_title, contact_description
        `;
      type PublicSettings = {
        name?: string | null;
        logo_url?: string | null;
        whatsapp?: string | null;
        instagram?: string | null;
        address?: string | null;
        show_prices?: boolean | null;
        christmas_mode?: boolean | null;
        brand_background?: string | null;
        brand_primary?: string | null;
        brand_secondary?: string | null;
        brand_accent?: string | null;
        hero_title?: string | null;
        hero_subtitle?: string | null;
        hero_cta_primary?: string | null;
        hero_cta_secondary?: string | null;
        bento_kicker?: string | null;
        bento_title?: string | null;
        bento_description?: string | null;
        how_it_works_title?: string | null;
        contact_title?: string | null;
        contact_description?: string | null;
      };
      const fromView = await supabase
        .from("public_company_settings" as never)
        .select(columns)
        .limit(1)
        .maybeSingle();
      if (!fromView.error && fromView.data) return fromView.data as PublicSettings;
      const { data } = await supabase
        .from("company_settings")
        .select(columns)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data as PublicSettings | null;
    },
    staleTime: 5 * 60 * 1000,
  });

  const waDigits = normalizeBrazilWhatsApp(data?.whatsapp) || WHATSAPP_NUMBER;
  const insta = normalizeInstagram(data?.instagram);

  return {
    name: data?.name ?? "Decode Analytics",
    logoUrl: "/brand/decode-logo.png",
    brandBackground: data?.brand_background ?? "#0B1026",
    brandPrimary: data?.brand_primary ?? "#22D3EE",
    brandSecondary: data?.brand_secondary ?? "#087CF0",
    brandAccent: data?.brand_accent ?? "#7138F5",
    whatsappDigits: waDigits,
    whatsappDisplay: data?.whatsapp?.trim() || formatBrPhone(waDigits),
    instagram: insta.handle,
    instagramUrl: insta.url,
    address: data?.address ?? `${STORE_CONTACT.address}, ${STORE_CONTACT.city}`,
    email: STORE_CONTACT.email,
    mapsUrl: data?.address
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.address)}`
      : STORE_CONTACT.mapsUrl,
    hours: STORE_CONTACT.hours,
    showPrices: data?.show_prices !== false,
    christmasMode: data?.christmas_mode !== false,
    heroTitle: data?.hero_title ?? "DESIGN, TECNOLOGIA<br />& IMPRESSÃO",
    heroSubtitle:
      data?.hero_subtitle ??
      "Design, manutenção de computadores, social media, programação e produtos gráficos com atendimento próximo e soluções sob medida.",
    heroCtaPrimary: data?.hero_cta_primary ?? "Ver produtos",
    heroCtaSecondary: data?.hero_cta_secondary ?? "Enviar minha arte",
    bentoKicker: data?.bento_kicker ?? "Soluções Decode",
    bentoTitle: data?.bento_title ?? "PRODUTOS E SERVIÇOS",
    bentoDescription:
      data?.bento_description ?? "Explore nossas soluções e peça um orçamento sob medida.",
    howItWorksTitle: data?.how_it_works_title ?? "Do primeiro contato ao resultado",
    contactTitle: data?.contact_title ?? "Fale com a Decode Analytics",
    contactDescription:
      data?.contact_description ??
      "Tire dúvidas sobre prazos, materiais ou peça um orçamento personalizado pelo nosso canal oficial.",
  };
}

/**
 * Preços na loja pública: exibidos onde houver preço real cadastrado
 * (base_price > 0); item sem preço continua "Sob consulta". O lojista pode
 * ocultar tudo em Configurações > Preços na loja online (show_prices).
 */
export function useShowPrices() {
  return useCompanyInfo().showPrices;
}

export function useWaLink() {
  const info = useCompanyInfo();
  return (message: string) =>
    `https://wa.me/${info.whatsappDigits}?text=${encodeURIComponent(
      withReferral(message, storedReferral()),
    )}`;
}
