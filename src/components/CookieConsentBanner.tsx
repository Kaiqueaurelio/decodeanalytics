import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Cookie, Settings2, ShieldCheck, X } from "lucide-react";
import {
  readCookieConsent,
  saveCookieConsent,
  type CookieConsentPreferences,
} from "@/lib/consent";
import { installAnalytics } from "@/lib/analytics";

const OPEN_PREFS_EVENT = "decode:open-cookie-preferences";

export function openCookiePreferences() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_PREFS_EVENT));
  }
}

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const existing = readCookieConsent();
    if (!existing) {
      setVisible(true);
    } else {
      setAnalytics(existing.analytics);
      setMarketing(existing.marketing);
    }

    const onOpenPrefs = () => {
      const current = readCookieConsent();
      setAnalytics(current?.analytics ?? false);
      setMarketing(current?.marketing ?? false);
      setCustomizing(true);
      setVisible(true);
    };

    window.addEventListener(OPEN_PREFS_EVENT, onOpenPrefs);
    return () => window.removeEventListener(OPEN_PREFS_EVENT, onOpenPrefs);
  }, []);

  if (!visible) return null;

  const applyChoice = (
    next: Pick<CookieConsentPreferences, "analytics" | "marketing" | "source">,
  ) => {
    saveCookieConsent(next);
    if (next.analytics) {
      installAnalytics();
    }
    setVisible(false);
    setCustomizing(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Preferências de cookies e privacidade"
      className="fixed inset-x-3 bottom-3 z-[9998] mx-auto max-w-2xl rounded-2xl border border-white/15 bg-[#0B1026]/95 p-4 text-slate-100 shadow-2xl backdrop-blur-xl sm:inset-x-6 sm:bottom-5 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#087CF0]/20 text-[#22D3EE]"
          >
            <Cookie className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-white">
              Sua privacidade e uso de cookies
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Usamos cookies essenciais para manter sua sessão e carrinho funcionando.
              Cookies analíticos e publicitários só são ativados com o seu consentimento.{" "}
              <Link to="/privacidade" className="underline text-[#22D3EE] hover:text-white">
                Política de Privacidade
              </Link>{" "}
              e{" "}
              <Link to="/cookies" className="underline text-[#22D3EE] hover:text-white">
                Política de Cookies
              </Link>
              .
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => applyChoice({ analytics: false, marketing: false, source: "banner" })}
          aria-label="Fechar e manter apenas cookies essenciais"
          className="!min-h-0 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {customizing && (
        <div className="mt-4 space-y-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-white flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Essenciais (sempre ativos)
              </p>
              <p className="text-slate-400">
                Autenticação, segurança, carrinho e preferências de interface.
              </p>
            </div>
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              Ativo
            </span>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-white/10 pt-2.5">
            <div>
              <p className="font-semibold text-white">Analíticos</p>
              <p className="text-slate-400">
                Métricas agregadas de navegação para melhorar páginas e catálogo.
              </p>
            </div>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="h-4 w-4 accent-[#22D3EE]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-white/10 pt-2.5">
            <div>
              <p className="font-semibold text-white">Publicitários</p>
              <p className="text-slate-400">
                Mensuração de campanhas quando habilitada.
              </p>
            </div>
            <input
              type="checkbox"
              checked={marketing}
              onChange={(e) => setMarketing(e.target.checked)}
              className="h-4 w-4 accent-[#22D3EE]"
            />
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {!customizing ? (
          <button
            type="button"
            onClick={() => setCustomizing(true)}
            className="!min-h-0 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Personalizar
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              applyChoice({ analytics, marketing, source: "preferences" })
            }
            className="!min-h-0 inline-flex items-center rounded-xl border border-[#22D3EE]/50 bg-[#22D3EE]/15 px-3.5 py-2 text-xs font-bold text-[#22D3EE] transition hover:bg-[#22D3EE]/25"
          >
            Salvar preferências
          </button>
        )}

        <button
          type="button"
          onClick={() => applyChoice({ analytics: false, marketing: false, source: "banner" })}
          className="!min-h-0 inline-flex items-center rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
        >
          Apenas essenciais
        </button>

        <button
          type="button"
          onClick={() => applyChoice({ analytics: true, marketing: true, source: "banner" })}
          className="!min-h-0 inline-flex items-center rounded-xl bg-gradient-to-r from-[#087CF0] via-[#22D3EE] to-[#7138F5] px-4 py-2 text-xs font-bold text-[#080C16] shadow-md transition hover:brightness-110"
        >
          Aceitar todos
        </button>
      </div>
    </div>
  );
}
