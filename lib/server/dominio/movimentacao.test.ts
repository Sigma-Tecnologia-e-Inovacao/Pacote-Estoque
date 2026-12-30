import { describe, expect, it } from "vitest";
import { type ItemMovimentavel, avaliarMovimentacao, efeitoNoEstoque, volumeDaMovimentacao } from "./movimentacao";
import { consolidarResumo } from "./resumo";

const item = (extra: Partial<ItemMovimentavel> = {}): ItemMovimentavel => ({
  id: 1,
  codigo: "X-1",
  status: "DISPONIVEL",
  possuiNp: false,
  unidade: "UN",
  unidadeFracionavel: false,
  quantidade: 10,
  volume: 4,
  ...extra,
});

const no = (extra: Partial<NonNullable<ItemMovimentavel["noProjeto"]>> = {}) => ({ codigo: "P-1", nome: "Projeto", vinculado: true, quantidade: 3, ...extra });

describe("efeitoNoEstoque", () => {
  it("comum: entrada soma, saída tira", () => {
    expect(efeitoNoEstoque({ tipo: "ENTRADA" })).toBe(1);
    expect(efeitoNoEstoque({ tipo: "SAIDA" })).toBe(-1);
  });
  it("tela do projeto: entrada aloca (-1); devolução soma (+1); outra saída não mexe (0)", () => {
    expect(efeitoNoEstoque({ tipo: "ENTRADA", deProjeto: true })).toBe(-1);
    expect(efeitoNoEstoque({ tipo: "SAIDA", deProjeto: true, motivo: "DEVOLUCAO_AO_ESTOQUE" })).toBe(1);
    expect(efeitoNoEstoque({ tipo: "SAIDA", deProjeto: true, motivo: "CONSUMO" })).toBe(0);
  });
});

describe("avaliarMovimentacao", () => {
  it("item baixado não movimenta", () => {
    expect(avaliarMovimentacao(item({ status: "BAIXADO" }), { tipo: "ENTRADA", quantidade: 1, volume: 0 })).toEqual({ codigo: "ITEM_BAIXADO" });
  });

  it("fração só em unidade fracionável", () => {
    expect(avaliarMovimentacao(item(), { tipo: "ENTRADA", quantidade: 1.5, volume: 0 })).toMatchObject({ codigo: "QUANTIDADE_FRACIONADA_NAO_PERMITIDA", unidade: "UN" });
    expect(avaliarMovimentacao(item({ unidadeFracionavel: true }), { tipo: "ENTRADA", quantidade: 1.5, volume: 0 })).toBeNull();
    // Sem a informação da unidade, a regra não se aplica.
    expect(avaliarMovimentacao(item({ unidadeFracionavel: undefined }), { tipo: "ENTRADA", quantidade: 1.5, volume: 0 })).toBeNull();
  });

  it("saída não passa do saldo de quantidade nem de volume", () => {
    expect(avaliarMovimentacao(item(), { tipo: "SAIDA", quantidade: 10, volume: 0 })).toBeNull();
    expect(avaliarMovimentacao(item(), { tipo: "SAIDA", quantidade: 11, volume: 0 })).toMatchObject({ codigo: "SALDO_INSUFICIENTE", saldoAtualQuantidade: 10 });
    expect(avaliarMovimentacao(item(), { tipo: "SAIDA", quantidade: 1, volume: 5 })).toMatchObject({ codigo: "SALDO_INSUFICIENTE", saldoAtualVolume: 4 });
  });

  it("item com NP é unidade única: a entrada não passa de 1", () => {
    expect(avaliarMovimentacao(item({ possuiNp: true, quantidade: 0 }), { tipo: "ENTRADA", quantidade: 1, volume: 0 })).toBeNull();
    expect(avaliarMovimentacao(item({ possuiNp: true, quantidade: 1 }), { tipo: "ENTRADA", quantidade: 1, volume: 0 })).toMatchObject({ codigo: "ITEM_UNIDADE_UNICA" });
  });

  it("projeto: item fora do projeto é recusado antes de qualquer saldo", () => {
    expect(avaliarMovimentacao(item({ noProjeto: no({ vinculado: false }) }), { tipo: "SAIDA", quantidade: 1, volume: 0 })).toMatchObject({ codigo: "ITEM_FORA_DO_PROJETO", projetoCodigo: "P-1" });
  });

  it("saída comum com projeto também respeita o que o item tem no projeto", () => {
    expect(avaliarMovimentacao(item({ noProjeto: no({ quantidade: 3 }) }), { tipo: "SAIDA", quantidade: 4, volume: 0 })).toMatchObject({ codigo: "SALDO_INSUFICIENTE_NO_PROJETO", saldoNoProjeto: 3 });
  });

  it("tela do projeto: alocar exige saldo no principal", () => {
    const pedido = { tipo: "ENTRADA" as const, quantidade: 11, volume: 0, deProjeto: true };
    expect(avaliarMovimentacao(item({ noProjeto: no() }), pedido)).toMatchObject({ codigo: "ESTOQUE_INSUFICIENTE_PARA_ALOCAR", saldoAtualQuantidade: 10 });
    expect(avaliarMovimentacao(item({ noProjeto: no() }), { ...pedido, quantidade: 10 })).toBeNull();
  });

  it("tela do projeto: saída limitada ao saldo do projeto; devolução a item com NP não passa de 1", () => {
    const saida = { tipo: "SAIDA" as const, quantidade: 4, volume: 0, deProjeto: true, motivo: "CONSUMO" };
    expect(avaliarMovimentacao(item({ noProjeto: no({ quantidade: 3 }) }), saida)).toMatchObject({ codigo: "SALDO_INSUFICIENTE_NO_PROJETO" });
    const devolucao = { ...saida, quantidade: 1, motivo: "DEVOLUCAO_AO_ESTOQUE" };
    expect(avaliarMovimentacao(item({ possuiNp: true, quantidade: 1, noProjeto: no({ quantidade: 1 }) }), devolucao)).toMatchObject({ codigo: "ITEM_UNIDADE_UNICA" });
    expect(avaliarMovimentacao(item({ possuiNp: true, quantidade: 0, noProjeto: no({ quantidade: 1 }) }), devolucao)).toBeNull();
  });
});

describe("volumeDaMovimentacao", () => {
  const saida = (quantidade: number, volume = 0) => ({ tipo: "SAIDA" as const, quantidade, volume });
  it("entrada e saída com volume informado guardam o informado", () => {
    expect(volumeDaMovimentacao({ quantidade: 10, volume: 4 }, { tipo: "ENTRADA", quantidade: 5, volume: 2 })).toBe(2);
    expect(volumeDaMovimentacao({ quantidade: 10, volume: 4 }, saida(5, 3))).toBe(3);
  });
  it("saída sem volume leva a parte proporcional, inteira; zerando o saldo, todo o volume", () => {
    expect(volumeDaMovimentacao({ quantidade: 10, volume: 4 }, saida(5))).toBe(2);
    expect(volumeDaMovimentacao({ quantidade: 10, volume: 4 }, saida(3))).toBe(1);
    expect(volumeDaMovimentacao({ quantidade: 10, volume: 4 }, saida(10))).toBe(4);
  });
  it("item sem volume ou sem saldo não tem o que levar", () => {
    expect(volumeDaMovimentacao({ quantidade: 10, volume: 0 }, saida(5))).toBe(0);
    expect(volumeDaMovimentacao({ quantidade: 0, volume: 4 }, saida(1))).toBe(0);
  });
});

describe("consolidarResumo", () => {
  it("soma por unidade, separa entradas e saídas e conta os lançamentos", () => {
    const r = consolidarResumo("DIA", [
      { periodo: "2026-01-01", unidade: "UN", tipo: "ENTRADA", lancamentos: 2, quantidade: 10, volume: 1 },
      { periodo: "2026-01-02", unidade: "UN", tipo: "SAIDA", lancamentos: 1, quantidade: 0.1, volume: 0 },
      { periodo: "2026-01-02", unidade: "UN", tipo: "SAIDA", lancamentos: 1, quantidade: 0.2, volume: 0 },
      { periodo: "2026-01-02", unidade: "M", tipo: "ENTRADA", lancamentos: 1, quantidade: 2.5, volume: 0 },
    ]);
    expect(r.lancamentos).toEqual({ entradas: 3, saidas: 2 });
    expect(r.totais.map((t) => t.unidade)).toEqual(["M", "UN"]);
    const un = r.totais.find((t) => t.unidade === "UN")!;
    expect(un.entradas).toEqual({ lancamentos: 2, quantidade: 10, volume: 1 });
    expect(un.saidas.quantidade).toBe(0.3); // sem erro de ponto flutuante (0,1 + 0,2)
  });
});
