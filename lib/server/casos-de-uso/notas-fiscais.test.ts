import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/server/dominio/item";
import type { Movimentacao } from "@/lib/server/dominio/movimentacao";
import type { RepositorioDeNotasFiscais, TransacaoDeImportacao } from "@/lib/server/repositorios/notas-fiscais";
import type { NovaMovimentacao } from "@/lib/server/repositorios/movimentacoes";
import { importarNota } from "./notas-fiscais";

/**
 * A ordem do que a importação faz dentro da transação (sem Oracle): uma transação falsa registra as chamadas.
 * Endereço de onde sai a alocação (S-03) e ordem das travas (S-02).
 */
const xml = readFileSync(join(process.cwd(), "lib/server/testes/fixtures/nfe", "nfe-3-itens.xml"), "utf8");

function transacaoFalsa(enderecoDaCompra: (itemId: number) => number) {
  const chamadas: string[] = [];
  const movimentacoes: NovaMovimentacao[] = [];
  const tx: TransacaoDeImportacao = {
    inserirNota: async () => 1,
    garantirUnidades: async () => {},
    criarItem: async () => {
      throw new Error("não usado");
    },
    buscarItem: async (id) => ({ id, codigo: `I${id}`, projetos: [] }) as unknown as Item,
    vincularAoProjeto: async (itemId, projetoId) => {
      chamadas.push(`vincular:${itemId}`);
      return { vinculou: false, projeto: { id: projetoId, codigo: "P", nome: "Projeto" } };
    },
    gravarDePara: async () => {},
    travarItens: async (ids) => {
      chamadas.push(`travar:${ids.join(",")}`);
    },
    registrarMovimentacao: async (nova) => {
      movimentacoes.push(nova);
      const localizacaoId = nova.motivo === "COMPRA" ? enderecoDaCompra(nova.itemId) : (nova.localizacaoId ?? null);
      return { id: movimentacoes.length, motivo: nova.motivo, localizacaoId } as unknown as Movimentacao;
    },
    atualizarValorUnitario: async () => {},
    registrarLog: async () => {},
    finalizarNota: async () => {},
  };
  const notas = {
    buscarImportacaoPorChave: async () => null,
    buscarUnidades: async () => new Map<string, boolean>(),
    executarImportacao: async (_ator: unknown, executar: (t: TransacaoDeImportacao) => Promise<unknown>) => executar(tx),
  } as unknown as RepositorioDeNotasFiscais;
  return { chamadas, movimentacoes, deps: { notas, leitura: { limiteKb: 1024, limiteLinhas: 500, cnpjsEmpresa: [] } } };
}

/** Linhas 1 e 3 da nota em itens existentes (7 e 3, fora de ordem), ambas com projeto. */
const pedido = {
  xml,
  projetoIds: [5],
  linhas: [
    { nItem: 1, acao: "ENTRADA" as const, itemId: 7, quantidade: 1 },
    { nItem: 3, acao: "ENTRADA" as const, itemId: 3, quantidade: 10 },
  ],
};

describe("importarNota", () => {
  it("S-03: a alocação ao projeto sai do MESMO endereço em que a compra da linha entrou (dito explicitamente)", async () => {
    const f = transacaoFalsa((itemId) => 100 + itemId);
    await importarNota(f.deps, pedido, "u", null);
    const alocacoes = f.movimentacoes.filter((m) => m.motivo === "ALOCACAO");
    expect(alocacoes.map((m) => [m.itemId, m.localizacaoId])).toEqual([
      [7, 107],
      [3, 103],
    ]);
  });

  it("S-02: os itens existentes são travados em ordem crescente de id ANTES de qualquer vínculo ao projeto", async () => {
    const f = transacaoFalsa(() => 100);
    await importarNota(f.deps, pedido, "u", null);
    const primeiroVinculo = f.chamadas.findIndex((c) => c.startsWith("vincular:"));
    expect(primeiroVinculo).toBeGreaterThan(0);
    expect(f.chamadas.slice(0, primeiroVinculo)).toEqual(["travar:3,7"]);
  });
});
