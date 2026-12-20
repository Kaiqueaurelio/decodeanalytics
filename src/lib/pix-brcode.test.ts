import { describe, expect, it } from "vitest";
import { buildPixCopyPaste, crc16 } from "./pix-brcode";

describe("buildPixCopyPaste", () => {
  it("gera BR Code com chave, valor e CRC válido", () => {
    const code = buildPixCopyPaste({
      pixKey: "chave-exemplo@decode.example",
      amount: 1,
      merchantName: "Decode Analytics",
      merchantCity: "Carapicuíba",
      txid: "DECODE1018",
    });
    expect(code.startsWith("000201")).toBe(true);
    expect(code).toContain("br.gov.bcb.pix");
    expect(code).toContain("chave-exemplo@decode.example");
    expect(code).toContain("54041.00");
    expect(code).toContain("DECODE ANALYTICS");
    expect(code).toContain("CARAPICUIBA");
    expect(code.slice(-8, -4)).toBe("6304");
    expect(code.slice(-4)).toBe(crc16(code.slice(0, -4)));
  });

  it("formata centavos e limita nome/cidade", () => {
    const code = buildPixCopyPaste({
      pixKey: "12345678901",
      amount: 37.5,
      merchantName: "Nome Muito Longo Demais Para O Campo",
      merchantCity: "Cidade Muito Longa Demais",
    });
    expect(code).toContain("540537.50");
    expect(code).toContain("5925NOME MUITO LONGO DEMAIS P");
    expect(code).toContain("6015CIDADE MUITO LO");
  });

  it("recusa chave vazia e valor inválido", () => {
    expect(() =>
      buildPixCopyPaste({ pixKey: " ", amount: 1, merchantName: "D", merchantCity: "C" }),
    ).toThrow();
    expect(() =>
      buildPixCopyPaste({ pixKey: "x", amount: 0, merchantName: "D", merchantCity: "C" }),
    ).toThrow();
  });
});

import { parsePixCopyPaste } from "./pix-brcode";

describe("parsePixCopyPaste", () => {
  it("extrai valor exato, txid e valida CRC do código gerado", () => {
    const code = buildPixCopyPaste({
      pixKey: "chave-exemplo@decode.example",
      amount: 170,
      merchantName: "Decode Analytics",
      merchantCity: "Carapicuiba",
      txid: "DECODE1029",
    });
    const info = parsePixCopyPaste(code);
    expect(info.amount).toBe(170);
    expect(info.txid).toBe("DECODE1029");
    expect(info.crcValid).toBe(true);
  });

  it("detecta código adulterado pelo CRC", () => {
    const code = buildPixCopyPaste({
      pixKey: "chave-exemplo@decode.example",
      amount: 170,
      merchantName: "Decode Analytics",
      merchantCity: "Carapicuiba",
      txid: "DECODE1029",
    });
    const tampered = code.replace("170.00", "001.00");
    expect(parsePixCopyPaste(tampered).crcValid).toBe(false);
  });
});
