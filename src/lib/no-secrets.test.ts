import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Conceito: chave de API nunca no código. Segredos vivem só no servidor
// (Edge Function Secrets / variáveis do deploy); o frontend só recebe a
// chave pública/anon do Supabase, protegida por RLS. Este teste falha se um
// segredo conhecido for hardcoded em src/ ou supabase/.
const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: "NVIDIA nvapi-", re: /nvapi-[A-Za-z0-9_-]{20,}/ },
  { name: "OpenAI-style sk-", re: /\bsk-[A-Za-z0-9]{32,}\b/ },
  { name: "JWT service_role", re: /"role"\s*:\s*"service_role"/ },
  {
    name: "secret assignment",
    re: /(api[_-]?key|secret|private[_-]?key)\s*[:=]\s*["'][A-Za-z0-9_-]{24,}["']/i,
  },
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx|js|json|sql)$/.test(entry) ? [path] : [];
  });
}

describe("nenhum segredo hardcoded", () => {
  it("src/ e supabase/ sem chave secreta no código", () => {
    const files = [...walk("src"), ...walk("supabase")].filter(
      (f) => !f.endsWith("no-secrets.test.ts"),
    );
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const { name, re } of SECRET_PATTERNS) {
        if (re.test(text)) hits.push(`${file}: ${name}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it(".env fora do git e .env.example sem valores", () => {
    const gitignore = readFileSync(".gitignore", "utf8");
    expect(gitignore).toMatch(/^\.env$/m);
    const example = readFileSync(".env.example", "utf8");
    for (const line of example.split("\n")) {
      if (/^[A-Z_]+=/.test(line)) expect(line).toMatch(/=((https:\/\/)?your-[a-z0-9.-]+)?$/);
    }
  });
});
