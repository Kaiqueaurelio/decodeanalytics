import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Regra do Kaique: IA do site só NVIDIA, com a chave separada deste app.
// Este teste falha se Gemini/Google AI ou gateway de IA de terceiros
// voltar para o código (src/, supabase/, docs/ ou README).
const FORBIDDEN = [
  /gemini/i,
  /generativelanguage\.googleapis\.com/i,
  /ai\.gateway\.lovable\.dev/i,
  /LOVABLE_API_KEY/,
  /GOOGLE_AI_API_KEY/,
  /createGeminiProvider/,
  /createLovableGateway/,
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx|js|json|sql|md|css|html)$/.test(entry) ? [path] : [];
  });
}

describe("IA só NVIDIA", () => {
  it("sem Gemini/Google AI/gateway de terceiros no código e nos docs", () => {
    const files = [...walk("src"), ...walk("supabase"), ...walk("docs"), "README.md"].filter(
      (f) => !f.endsWith("no-gemini.test.ts"),
    );
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const re of FORBIDDEN) {
        if (re.test(text)) hits.push(`${file}: ${re.source}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
