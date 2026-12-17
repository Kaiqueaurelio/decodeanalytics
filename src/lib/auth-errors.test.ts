import { describe, expect, it } from "vitest";
import { traduzErroAuth } from "./auth-errors";
describe("traduzErroAuth", () => {
  it("traduz credenciais invalidas", () => {
    expect(traduzErroAuth("Invalid login credentials")).toContain("incorretos");
  });
  it("nao vaza mensagem crua desconhecida", () => {
    expect(traduzErroAuth("xyz internal")).not.toContain("xyz");
  });
});
