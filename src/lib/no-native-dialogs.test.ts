import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Regressão (17/12/2026): confirm()/prompt() nativos falham em silêncio em
// alguns navegadores/webviews. Usar confirmAction/promptFields de
// @/components/confirm-dialog.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

describe("sem confirm/prompt nativos", () => {
  it("src/ não usa confirm()/prompt()/alert() do navegador", () => {
    const hits: string[] = [];
    for (const file of walk("src")) {
      if (file.endsWith(".test.ts") || file.endsWith(".test.tsx")) continue;
      const text = readFileSync(file, "utf8");
      for (const line of text.split("\n")) {
        const code = line.replace(/\/\/.*$/, "");
        if (/(?<![\w.])(window\.)?(confirm|prompt|alert)\s*\(/.test(code)) {
          hits.push(`${file}: ${line.trim()}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
