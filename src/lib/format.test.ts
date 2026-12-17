import { describe, expect, it } from "vitest";
import { parseMoneyBR } from "./format";

describe("parseMoneyBR", () => {
  it("interpreta milhar e decimal brasileiros", () => {
    expect(parseMoneyBR("1.234,56")).toBe(1234.56);
    expect(parseMoneyBR("1.234.567,89")).toBe(1234567.89);
    expect(parseMoneyBR("12,50")).toBe(12.5);
    expect(parseMoneyBR("0,99")).toBe(0.99);
    expect(parseMoneyBR("R$ 1.234,56")).toBe(1234.56);
    expect(parseMoneyBR(" 37 ")).toBe(37);
  });

  it("decimal com ponto não vira milhar (12.50 não é 1250)", () => {
    expect(parseMoneyBR("12.50")).toBe(12.5);
    expect(parseMoneyBR("12.5")).toBe(12.5);
    expect(parseMoneyBR("1234.56")).toBe(1234.56);
  });

  it("ponto de milhar sem centavos", () => {
    expect(parseMoneyBR("1.234")).toBe(1234);
    expect(parseMoneyBR("1.234.567")).toBe(1234567);
  });

  it("sinal e zero", () => {
    expect(parseMoneyBR("-5,00")).toBe(-5);
    expect(parseMoneyBR("0")).toBe(0);
    expect(parseMoneyBR("0,00")).toBe(0);
    expect(parseMoneyBR(12.5)).toBe(12.5);
  });

  it("rejeita texto e formatos ambíguos em vez de chutar 0", () => {
    expect(parseMoneyBR("")).toBeNull();
    expect(parseMoneyBR("   ")).toBeNull();
    expect(parseMoneyBR("abc")).toBeNull();
    expect(parseMoneyBR("12a")).toBeNull();
    expect(parseMoneyBR("1,2,3")).toBeNull();
    expect(parseMoneyBR("1.23.4,5")).toBeNull();
    expect(parseMoneyBR(null)).toBeNull();
    expect(parseMoneyBR(undefined)).toBeNull();
    expect(parseMoneyBR(Number.NaN)).toBeNull();
  });
});
