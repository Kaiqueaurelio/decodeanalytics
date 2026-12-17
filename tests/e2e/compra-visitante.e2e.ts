import { test, expect } from "@playwright/test";
const BASE = process.env.BASE_URL ?? "http://localhost:8080";
// Fluxo visitante sem enviar nada: home -> catalogo -> produto -> orcamento.
test("visitante chega ao orcamento sem enviar", async ({ page }) => {
  await page.goto(BASE + "/");
  await expect(page.getByRole("link", { name: /explorar catálogo/i }).first()).toBeVisible();
  await page.goto(BASE + "/produtos?cat=Canecas");
  await expect(page.getByText(/caneca personalizada/i).first()).toBeVisible();
  await page.goto(BASE + "/orcamento");
  await expect(page.getByRole("button", { name: /enviar orçamento pelo whatsapp/i })).toBeVisible();
});
test("auth mostra recuperacao e cadastro", async ({ page }) => {
  await page.goto(BASE + "/auth");
  await expect(page.getByText(/esqueci minha senha/i)).toBeVisible();
  await expect(page.getByRole("tab", { name: /criar conta/i })).toBeVisible();
});
