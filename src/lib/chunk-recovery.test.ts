import { describe, expect, it } from "vitest";
import { isChunkLoadError } from "./chunk-recovery";

describe("isChunkLoadError", () => {
  it("detecta chunk antigo após deploy", () => {
    expect(
      isChunkLoadError(new Error("Failed to fetch dynamically imported module: /assets/x.js")),
    ).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed"))).toBe(true);
  });
  it("não confunde erro comum", () => {
    expect(isChunkLoadError(new Error("Network request failed"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});
