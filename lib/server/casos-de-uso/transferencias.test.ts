import { describe, expect, it, vi } from "vitest";
import type { Movimentacao } from "@/lib/server/dominio/movimentacao";
import { TransferenciaRecusadaError, type CodigoDaTransferenciaRecusada } from "@/lib/server/dominio/transferencia";
import { ErroHttp } from "@/lib/server/erros/http";
import { type DadosDaTransferencia, registrarTransferencia } from "./transferencias";

const dados: DadosDaTransferencia = {
  itens: [{ itemId: 7, quantidade: 2, volume: 0 }],
  origemId: 10,
  destinoId: 20,
  observacao: null,
  usuario: "Ana",
  chaveIdempotencia: null,
};

const recusando = (codigo: CodigoDaTransferenciaRecusada, extras: Record<string, unknown> = {}) => ({
  transferencias: { transferir: vi.fn(async () => { throw new TransferenciaRecusadaError(codigo, `recusa ${codigo}`, extras); }) },
});

const capturar = async (deps: Parameters<typeof registrarTransferencia>[0]): Promise<ErroHttp> => {
  try {
    await registrarTransferencia(deps, dados);
  } catch (erro) {
    return erro as ErroHttp;
  }
  throw new Error("não recusou");
};

describe("registrarTransferencia", () => {
  it("devolve o que o repositório gravou e passa ator e evento de log", async () => {
    const gravada = { id: 1 } as Movimentacao;
    const transferir = vi.fn(async () => [gravada]);
    const r = await registrarTransferencia({ transferencias: { transferir } }, dados);
    expect(r).toEqual([gravada]);
    expect(transferir).toHaveBeenCalledWith(dados, expect.objectContaining({ ator: expect.objectContaining({ nome: "Ana" }), evento: expect.any(Function) }));
  });

  it.each<[CodigoDaTransferenciaRecusada, number]>([
    ["ITEM_INEXISTENTE", 404],
    ["ORIGEM_SEM_SALDO", 409],
    ["ITEM_BAIXADO", 409],
    ["CHAVE_IDEMPOTENCIA_REUTILIZADA", 409],
    ["ITEM_REPETIDO", 422],
    ["MESMO_ENDERECO", 422],
    ["DESTINO_INVALIDO", 422],
    ["NP_INDIVISIVEL", 422],
    ["QUANTIDADE_FRACIONADA_NAO_PERMITIDA", 422],
  ])("a recusa %s vira HTTP %i", async (codigo, status) => {
    const erro = await capturar(recusando(codigo));
    expect(erro).toBeInstanceOf(ErroHttp);
    expect(erro.status).toBe(status);
  });

  it("o corpo da recusa leva o código, a mensagem e os detalhes do domínio", async () => {
    const erro = await capturar(recusando("ORIGEM_SEM_SALDO", { saldoNaOrigemQuantidade: 5 }));
    expect(erro.corpo).toMatchObject({ error: "ORIGEM_SEM_SALDO", message: "recusa ORIGEM_SEM_SALDO", saldoNaOrigemQuantidade: 5 });
  });

  it("item inexistente responde com o código ITEM_NAO_ENCONTRADO, como o lançamento avulso", async () => {
    expect((await capturar(recusando("ITEM_INEXISTENTE"))).corpo).toMatchObject({ error: "ITEM_NAO_ENCONTRADO" });
  });

  it("falha que não é do domínio segue adiante sem virar recusa", async () => {
    const deps = { transferencias: { transferir: vi.fn(async () => { throw new Error("banco caiu"); }) } };
    await expect(registrarTransferencia(deps, dados)).rejects.toThrow("banco caiu");
  });
});
