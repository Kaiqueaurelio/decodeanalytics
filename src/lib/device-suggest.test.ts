import { describe, expect, it } from "vitest";
import { canSuggest, detectDevice, proximityLabel, suggestForDevice } from "./device-suggest";

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  android:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
  windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  linux:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
};

describe("detectDevice", () => {
  it("reconhece iPhone, Android, Windows, Mac e Linux", () => {
    expect(detectDevice({ userAgent: UA.iphone })).toMatchObject({ os: "ios", label: "iPhone" });
    expect(detectDevice({ userAgent: UA.android })).toMatchObject({
      os: "android",
      formFactor: "celular",
    });
    expect(detectDevice({ userAgent: UA.windows })).toMatchObject({ os: "windows" });
    expect(detectDevice({ userAgent: UA.mac, maxTouchPoints: 0 })).toMatchObject({ os: "macos" });
    expect(detectDevice({ userAgent: UA.linux })).toMatchObject({ os: "linux" });
  });

  it("iPad disfarçado de Mac com toque vira iOS", () => {
    expect(detectDevice({ userAgent: UA.ipad, maxTouchPoints: 5 }).os).toBe("ios");
  });
});

describe("suggestForDevice", () => {
  it("sugere o serviço certo com preço real do catálogo", () => {
    expect(suggestForDevice(detectDevice({ userAgent: UA.iphone }))).toMatchObject({
      name: "Formatação de iOS",
      price: 80,
    });
    expect(suggestForDevice(detectDevice({ userAgent: UA.android }))).toMatchObject({ price: 35 });
    expect(suggestForDevice(detectDevice({ userAgent: UA.windows }))).toMatchObject({ price: 50 });
    expect(suggestForDevice(detectDevice({ userAgent: UA.mac }))).toMatchObject({ price: 95 });
  });
});

describe("canSuggest", () => {
  const base = {
    shownThisVisit: 0,
    lastShownAt: 0,
    now: 100000,
    tipsMuted: false,
    dismissedForever: false,
  };
  it("respeita Parar dicas, não mostrar de novo, teto e cooldown", () => {
    expect(canSuggest(base)).toBe(true);
    expect(canSuggest({ ...base, tipsMuted: true })).toBe(false);
    expect(canSuggest({ ...base, dismissedForever: true })).toBe(false);
    expect(canSuggest({ ...base, shownThisVisit: 3 })).toBe(false);
    expect(canSuggest({ ...base, lastShownAt: base.now - 1000 })).toBe(false);
    expect(canSuggest({ ...base, lastShownAt: base.now - 60000 })).toBe(true);
  });
});

describe("proximityLabel", () => {
  it("rótulo grosseiro sem guardar coordenada", () => {
    expect(proximityLabel(-23.5377, -46.8319)).toContain("pertinho");
    expect(proximityLabel(-22.9068, -43.1729)).toContain("on-line");
  });
});
