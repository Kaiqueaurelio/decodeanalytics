/**
 * E2E: fallback do avatar da Ella e da mascote flutuante quando uma imagem falha.
 *
 * As páginas de conversa continuam usando EllaAvatar (ella-avatar*.jpg).
 * O EllaFab usa a mascote Decode (decode-mascot-idle.webp) e deve voltar
 * ao avatar de contingência da Ella caso o arquivo da mascote falhe.
 *
 * Run: bunx playwright test tests/e2e/ella-avatar-fallback.e2e.ts
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:8080";
const AVATAR_URL_RE = /(?:ella-avatar.*\.jpe?g|decode-mascot-idle\.webp)(\?.*)?$/i;
const FALLBACK_TIMEOUT_MS = 20_000;

async function blockAvatar(page: import("@playwright/test").Page) {
  const attempts: string[] = [];
  await page.route(AVATAR_URL_RE, (route) => {
    attempts.push(route.request().url());
    return route.abort("failed");
  });
  return attempts;
}

async function expectFallbackVisible(page: import("@playwright/test").Page) {
  const fallback = page.getByRole("img", { name: /Avatar de Ella/i }).first();
  await expect(fallback).toBeVisible({ timeout: FALLBACK_TIMEOUT_MS });
  await expect(fallback).toContainText("ER");
}

test.describe("EllaAvatar fallback (falha de rede)", () => {
  test("/assistente exibe iniciais 'ER' após esgotar retries", async ({ page }) => {
    const attempts = await blockAvatar(page);
    await page.goto(`${BASE}/assistente`, { waitUntil: "domcontentloaded" });
    await expectFallbackVisible(page);
    expect(attempts.length).toBeGreaterThanOrEqual(2);
  });

  test("/ella exibe fallback quando o avatar falha", async ({ page }) => {
    await blockAvatar(page);
    const resp = await page.goto(`${BASE}/ella`, { waitUntil: "domcontentloaded" });
    if (page.url().includes("/auth")) {
      test.skip(true, "/ella requer sessão autenticada; forneça auth E2E para validar aqui.");
      return;
    }
    expect(resp?.ok()).toBeTruthy();
    await expectFallbackVisible(page);
  });

  test("EllaFab (home) exibe fallback quando a mascote não carrega", async ({ page }) => {
    await blockAvatar(page);
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    const fab = page.getByRole("link", { name: /Abrir Ella/i });
    if ((await fab.count()) === 0) {
      test.skip(true, "EllaFab só aparece para admins; forneça sessão de admin para validar.");
      return;
    }
    const fallback = fab.getByRole("img", { name: /Avatar de Ella/i }).first();
    await expect(fallback).toBeVisible({ timeout: FALLBACK_TIMEOUT_MS });
    await expect(fallback).toContainText("ER");
  });

  test("EllaFab carrega a mascote frontal quando o arquivo está disponível", async ({ page }) => {
    await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
    const fab = page.getByRole("link", { name: /Abrir Ella/i });
    if ((await fab.count()) === 0) {
      test.skip(true, "EllaFab só aparece para admins; forneça sessão de admin para validar.");
      return;
    }
    const mascot = fab.locator('img[alt="Mascote Decode Analytics"]');
    await expect(mascot).toBeVisible();
    await expect
      .poll(async () => mascot.evaluate((el: HTMLImageElement) => el.naturalWidth), {
        timeout: 10_000,
      })
      .toBeGreaterThan(0);
  });
});
