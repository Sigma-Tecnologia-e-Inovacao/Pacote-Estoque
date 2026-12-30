import { describe, expect, it } from "vitest";
import { anoValido, codigoDoEquipamento, problemasDaFicha, textoOuNulo } from "./ficha";
import { abaixoDoMinimo, valorTotalDe } from "./item";

describe("valor total do item", () => {
  it("é o preço unitário × o saldo, ao centavo; null sem preço", () => {
    expect(valorTotalDe(12.5, 4)).toBe(50);
    expect(valorTotalDe(0.1, 3)).toBe(0.3); // sem erro de ponto flutuante
    expect(valorTotalDe(1.99, 2.5)).toBe(4.98);
    expect(valorTotalDe(null, 10)).toBeNull();
    expect(valorTotalDe(5, 0)).toBe(0);
  });
});

describe("abaixo do mínimo", () => {
  it("só com mínimo configurado e saldo ESTRITAMENTE abaixo dele", () => {
    expect(abaixoDoMinimo({ estoqueMinimo: 10, quantidade: 9 })).toBe(true);
    expect(abaixoDoMinimo({ estoqueMinimo: 10, quantidade: 10 })).toBe(false);
    expect(abaixoDoMinimo({ estoqueMinimo: null, quantidade: 0 })).toBe(false);
    expect(abaixoDoMinimo({ estoqueMinimo: 0, quantidade: 0 })).toBe(false);
  });
});

describe("ficha do catálogo", () => {
  const ok = {
    descricao: "Robô colaborativo",
    fabricante: "Acme",
    modelo: "R-1",
    anoLancamento: 2023,
    descricaoCurta: "Robô para tarefas leves.",
    descricaoCompleta: "Robô colaborativo de seis eixos para bancada.",
  };
  const hoje = new Date("2026-11-13T12:00:00Z");

  it("dados completos não têm problema", () => {
    expect(problemasDaFicha(ok, hoje)).toEqual({});
  });

  it("aponta cada campo que falta, com a mensagem em português", () => {
    const p = problemasDaFicha({ descricao: "a", fabricante: null, modelo: " ", anoLancamento: null, descricaoCurta: "curta", descricaoCompleta: null }, hoje);
    expect(Object.keys(p).sort()).toEqual(["anoLancamento", "descricao", "descricaoCompleta", "descricaoCurta", "fabricante", "modelo"]);
    expect(p.fabricante).toBe("Para o catálogo, informe o fornecedor (marca).");
  });

  it("respeita os limites: descrição 120, marca e modelo 80, curta de 10 a 300, completa de 20", () => {
    expect(problemasDaFicha({ ...ok, descricao: "d".repeat(121) }, hoje)).toHaveProperty("descricao");
    expect(problemasDaFicha({ ...ok, descricao: "d".repeat(120) }, hoje)).toEqual({});
    expect(problemasDaFicha({ ...ok, fabricante: "f".repeat(81) }, hoje)).toHaveProperty("fabricante");
    expect(problemasDaFicha({ ...ok, modelo: "m".repeat(81) }, hoje)).toHaveProperty("modelo");
    expect(problemasDaFicha({ ...ok, descricaoCurta: "x".repeat(9) }, hoje)).toHaveProperty("descricaoCurta");
    expect(problemasDaFicha({ ...ok, descricaoCurta: "x".repeat(10) }, hoje)).toEqual({});
    expect(problemasDaFicha({ ...ok, descricaoCurta: "x".repeat(301) }, hoje)).toHaveProperty("descricaoCurta");
    expect(problemasDaFicha({ ...ok, descricaoCompleta: "x".repeat(19) }, hoje)).toHaveProperty("descricaoCompleta");
  });

  it("o ano vai de 1900 até o ano que vem", () => {
    expect(anoValido(1900, hoje)).toBe(true);
    expect(anoValido(1899, hoje)).toBe(false);
    expect(anoValido(2027, hoje)).toBe(true);
    expect(anoValido(2028, hoje)).toBe(false);
    expect(anoValido(2020.5, hoje)).toBe(false);
  });

  it("texto em branco vale como 'não informado'", () => {
    expect(textoOuNulo("  x ")).toBe("x");
    expect(textoOuNulo("   ")).toBeNull();
    expect(textoOuNulo(undefined)).toBeNull();
  });

  it("o código do equipamento é EQP- com pelo menos 4 dígitos", () => {
    expect(codigoDoEquipamento(1)).toBe("EQP-0001");
    expect(codigoDoEquipamento(32)).toBe("EQP-0032");
    expect(codigoDoEquipamento(12345)).toBe("EQP-12345");
  });
});
