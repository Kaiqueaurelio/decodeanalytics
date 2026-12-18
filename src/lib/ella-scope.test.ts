import { describe, expect, it } from "vitest";
import { ELLA_OUT_OF_SCOPE_RESPONSE, isDecodeScopeMessage } from "./ella-scope";

describe("escopo da Ella — só Decode Analytics", () => {
  it("recusa assunto fora da empresa sem responder o conteúdo", () => {
    expect(isDecodeScopeMessage("Qual é a capital do Brasil?")).toBe(false);
    expect(isDecodeScopeMessage("Me conta uma piada")).toBe(false);
    expect(isDecodeScopeMessage("Quem ganhou o jogo ontem?")).toBe(false);
    expect(ELLA_OUT_OF_SCOPE_RESPONSE).not.toContain("Brasília");
    expect(ELLA_OUT_OF_SCOPE_RESPONSE).toContain("Decode Analytics");
  });

  it("responde produto, preço, orçamento, pedido e tarefas da empresa", () => {
    expect(isDecodeScopeMessage("Qual o preço da caneca personalizada?")).toBe(true);
    expect(isDecodeScopeMessage("Quero um orçamento de camisetas")).toBe(true);
    expect(isDecodeScopeMessage("Como está meu pedido?")).toBe(true);
    expect(isDecodeScopeMessage("Qual o saldo do caixa hoje?")).toBe(true);
    expect(isDecodeScopeMessage("Cria uma OS para o cliente João")).toBe(true);
    expect(isDecodeScopeMessage("Oi, tudo bem?")).toBe(true);
  });
});
