import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DRAG_QUIPS,
  LAND_QUIPS,
  MASCOT_ESSENTIAL_POSES,
  MASCOT_MOOD_SRC,
  MASCOT_POSE_SRC,
  SHAKE_QUIPS,
  TAP_QUIPS,
  getContextualTips,
} from "./tips";

const PUBLIC_DIR = resolve(process.cwd(), "public");

describe("Ella mascot assets and tips", () => {
  it("maps every mascot pose and mood to an existing non-empty asset", () => {
    // Repertório de poses da Ella de vestido azul; rosto nos moods.
    expect(new Set(Object.values(MASCOT_POSE_SRC)).size).toBe(Object.keys(MASCOT_POSE_SRC).length);
    expect(new Set(Object.values(MASCOT_MOOD_SRC)).size).toBe(1);
    for (const src of [...Object.values(MASCOT_POSE_SRC), ...Object.values(MASCOT_MOOD_SRC)]) {
      expect(src.startsWith("/ella/")).toBe(true);
      expect(src.endsWith(".svg")).toBe(true);
      const diskPath = resolve(PUBLIC_DIR, src.slice(1));
      expect(existsSync(diskPath)).toBe(true);
      expect(statSync(diskPath).size).toBeGreaterThan(1024);
      // Teto mobile: nenhuma pose pode pesar no celular.
      expect(statSync(diskPath).size).toBeLessThan(60 * 1024);
    }
  });

  it("preloads only the essential poses first (mobile-first)", () => {
    expect(MASCOT_ESSENTIAL_POSES.length).toBeLessThanOrEqual(7);
    for (const pose of MASCOT_ESSENTIAL_POSES) {
      expect(MASCOT_POSE_SRC[pose]).toBeTruthy();
    }
    // Repertório das 32 poses presente no mapa.
    expect(Object.keys(MASCOT_POSE_SRC).length).toBeGreaterThanOrEqual(32);
  });

  it("returns route-specific tips first for public storefront routes", () => {
    const cartTips = getContextualTips("public", "/carrinho");
    expect(cartTips[0]?.text).toContain("Falta pouco");
    expect(cartTips.length).toBeGreaterThan(1);

    const productTips = getContextualTips("public", "/produto/adesivo-vinil");
    expect(productTips[0]?.text).toContain("Gostou desse produto");
  });

  it("returns route-specific tips first for staff panel routes", () => {
    const orderTips = getContextualTips("staff", "/orders");
    expect(orderTips[0]?.text).toContain("OS");

    const cashTips = getContextualTips("staff", "/pdv");
    expect(cashTips[0]?.text).toContain("caixa");
  });

  it("ensures every interactive reaction quip references valid moods and poses", () => {
    const quips = [...DRAG_QUIPS, ...SHAKE_QUIPS, ...LAND_QUIPS, ...TAP_QUIPS];
    for (const quip of quips) {
      expect(quip.text.trim().length).toBeGreaterThan(0);
      expect(MASCOT_MOOD_SRC[quip.mood]).toBeTruthy();
      if (quip.pose) {
        expect(MASCOT_POSE_SRC[quip.pose]).toBeTruthy();
      }
    }
  });
});
