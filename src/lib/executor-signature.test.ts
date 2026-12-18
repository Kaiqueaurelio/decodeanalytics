import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Assinatura do executor: salva em company_settings (só equipe via RLS),
// desenhada no PDF da OS/comprovante e fora da view pública da vitrine.
describe("assinatura do executor", () => {
  it("PDF desenha a assinatura e a view pública não a expõe", () => {
    const pdf = readFileSync("src/lib/pdf.ts", "utf8");
    expect(pdf).toContain("drawExecutorSignature");
    expect(pdf.match(/drawExecutorSignature\(doc, opts\.company\.executor_signature/g)).toHaveLength(3);
    const view = readFileSync(
      "supabase/migrations/20261217114500_public_company_settings.sql",
      "utf8",
    );
    expect(view).not.toContain("executor_signature");
    const migration = readFileSync(
      "supabase/migrations/20261218120000_executor_signature.sql",
      "utf8",
    );
    expect(migration).toContain("executor_signature");
  });
});

import { isSimplePrinterOrder } from "./pdf";
describe("OS simples de impressora", () => {
  it("impressora Elgin é simples; notebook/celular não", () => {
    const items = [{ description: "Instalação da impressora térmica Elgin Bematech i9 Full", quantity: 1, unit_price: 170, subtotal: 170 }];
    expect(isSimplePrinterOrder({ order: { technical_data: { equipment: "Outro", brand: "Elgin", model: "Bematech i9 Full" } }, items })).toBe(true);
    expect(isSimplePrinterOrder({ order: { technical_data: { equipment: "Notebook" } }, items })).toBe(false);
    expect(isSimplePrinterOrder({ order: { technical_data: { equipment: "Smartphone" } }, items })).toBe(false);
  });
});
