import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Regressão (17/12/2026): extrair método do supabase-js sem bind quebra em
// produção — rpc solto derrubou a baixa (reading 'rest') e .update solto
// derrubou o salvar de Configurações (reading 'cloneRequestState').
// Método do cliente/builder só pode ser chamado no objeto, ou com .bind().
const UNBOUND_PATTERNS: Array<{ name: string; re: RegExp }> = [
  {
    name: "método do builder extraído (.update/.insert/.delete/.upsert/.select as)",
    re: /\.(update|insert|delete|upsert|select)\s+as\s+(unknown|never)\b/,
  },
  {
    name: "rpc/from extraído sem bind",
    re: /=\s*(supabase|client|sb|db)\.(rpc|from)\s*(as|;|\))/,
  },
  {
    name: "destructuring de método do supabase",
    re: /const\s*\{[^}]*\}\s*=\s*(supabase|client)\s*;/,
  },
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

describe("supabase-js sem método solto (bind)", () => {
  it("src/ sem extrair método do cliente/builder sem bind", () => {
    const files = walk("src").filter((f) => !f.endsWith("no-unbound-supabase.test.ts"));
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const { name, re } of UNBOUND_PATTERNS) {
        if (re.test(text)) hits.push(`${file}: ${name}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
