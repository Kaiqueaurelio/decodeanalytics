import { describe, expect, it } from "vitest";
import { isValidPin, waitSeconds } from "./pin-lock";
describe("pin-lock", () => {
  it("aceita só 6 dígitos", () => {
    expect(isValidPin("123456")).toBe(true);
    expect(isValidPin("12345")).toBe(false);
    expect(isValidPin("12345a")).toBe(false);
  });
  it("espera cresce após erros", () => {
    expect(waitSeconds(2)).toBe(0);
    expect(waitSeconds(3)).toBe(15);
    expect(waitSeconds(5)).toBe(60);
    expect(waitSeconds(99)).toBe(300);
  });
});
