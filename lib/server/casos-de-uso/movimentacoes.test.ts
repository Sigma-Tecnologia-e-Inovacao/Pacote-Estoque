import { describe, expect, it, vi } from "vitest";
import { DuplicidadeError, ReferenciaInvalidaError, ValorForaDoLimiteError } from "@/lib/server/db/erros-oracle";
import type { ItemMovimentavel, Movimentacao } from "@/lib/server/dominio/movimentacao";
import type { RepositorioDeMovimentacoes } from "@/lib/server/repositorios/movimentacoes";
import { type DepsDeMovimentacoes, listarMovimentacoes, listarMovimentacoesDoItem, registrarEntrada, registrarNoProjeto, registrarSaida, resumirMovimentacoes } from "./movimentacoes";

const movimentacao = (extra: Partial<Movimentacao> = {}): Movimentacao => ({
  id: 1,
  item: { id: 7, codigo: "X-1", descricao: "Item", unidade: "UN", localizacao: null, valorUnitario: null },
  tipo: "ENTRADA",
  motivo: "COMPRA",
  quantidade: 5,
  volume: 0,
  projeto: null,
  responsavel: "Ana",
  documento: null,
  destino: null,
  observacao: null,
  dataMov: new Date(),
  usuario: "Ana",
  deProjeto: false,
  notaFiscal: null,
  localizacaoId: null,
  localizacaoDestinoId: null,
  saldoAposQuantidade: 5,
  saldoAposVolume: 0,
  ...extra,
});

const itemDoBanco: ItemMovimentavel = { id: 7, codigo: "X-1", status: "DISPONIVEL", possuiNp: false, unidade: "UN", unidadeFracionavel: false, quantidade: 8, volume: 0 };

function montar(sobrescrever: Partial<RepositorioDeMovimentacoes> = {}) {
  const movimentacoes = {
    // Simula o repositório: chama a validação com o item travado e devolve a movimentação.
    registrar: vi.fn(async (_n: unknown, validar: (i: ItemMovimentavel) => void) => {
      validar(itemDoBanco);
      return movimentacao();
    }),
    buscarPorChave: vi.fn(async () => null),
    buscarUsuarioAtivo: vi.fn(async (nome: string) => (nome.toLowerCase() === "ana" ? "Ana" : null)),
    itemExiste: vi.fn(async () => true),
    listar: vi.fn(async () => ({ items: [], meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } })),
    resumir: vi.fn(async () => ({ serie: [], porGrupo: [] })),
    ...sobrescrever,
  } as unknown as RepositorioDeMovimentacoes;
  const deps: DepsDeMovimentacoes = { movimentacoes };
  return { deps, movimentacoes };
}

const lancamento = { itemId: 7, motivo: "COMPRA" as const, quantidade: 5, volume: 0, projetoId: null, responsavel: null, documento: null, destino: null, observacao: null, usuario: "Ana", chaveIdempotencia: null };

describe("registrar", () => {
  it("sem responsável vale o usuário logado; com responsável, a grafia cadastrada", async () => {
    const a = montar();
    await registrarEntrada(a.deps, lancamento);
    expect(a.movimentacoes.registrar).toHaveBeenCalledWith(expect.objectContaining({ responsavel: "Ana", tipo: "ENTRADA" }), expect.any(Function), expect.anything());
    const b = montar();
    await registrarEntrada(b.deps, { ...lancamento, responsavel: " ANA " });
    expect(b.movimentacoes.registrar).toHaveBeenCalledWith(expect.objectContaining({ responsavel: "Ana" }), expect.any(Function), expect.anything());
  });

  it("responsável inexistente ou inativo é 422 e nada é gravado", async () => {
    const { deps, movimentacoes } = montar();
    await expect(registrarEntrada(deps, { ...lancamento, responsavel: "Fulano" })).rejects.toMatchObject({ status: 422, corpo: expect.objectContaining({ error: "RESPONSAVEL_INEXISTENTE" }) });
    expect(movimentacoes.registrar).not.toHaveBeenCalled();
  });

  it("com projeto, entrada e saída são lançamentos DE PROJETO", async () => {
    const e = montar();
    await registrarEntrada(e.deps, { ...lancamento, projetoId: 3 });
    expect(e.movimentacoes.registrar).toHaveBeenCalledWith(expect.objectContaining({ deProjeto: true }), expect.any(Function), expect.anything());
    const s = montar();
    await registrarSaida(s.deps, { ...lancamento, motivo: "CONSUMO", projetoId: 3 });
    expect(s.movimentacoes.registrar).toHaveBeenCalledWith(expect.objectContaining({ deProjeto: true, tipo: "SAIDA" }), expect.any(Function), expect.anything());
    const p = montar();
    await registrarNoProjeto(p.deps, "ENTRADA", { ...lancamento, motivo: "ALOCACAO", projetoId: 3 });
    expect(p.movimentacoes.registrar).toHaveBeenCalledWith(expect.objectContaining({ deProjeto: true }), expect.any(Function), expect.anything());
  });

  it("violação das regras vira 409 com o saldo atual no corpo", async () => {
    const { deps } = montar();
    await expect(registrarSaida(deps, { ...lancamento, motivo: "CONSUMO", quantidade: 9 })).rejects.toMatchObject({
      status: 409,
      corpo: expect.objectContaining({ error: "SALDO_INSUFICIENTE", saldoAtualQuantidade: 8, quantidadeSolicitada: 9, itemId: 7 }),
    });
  });

  it("fração em unidade inteira é 422 (não 409)", async () => {
    const { deps } = montar();
    await expect(registrarEntrada(deps, { ...lancamento, quantidade: 1.5 })).rejects.toMatchObject({ status: 422, corpo: expect.objectContaining({ error: "QUANTIDADE_FRACIONADA_NAO_PERMITIDA" }) });
  });

  it("item inexistente é 404", async () => {
    const { deps } = montar({ registrar: vi.fn(async () => null) });
    await expect(registrarEntrada(deps, lancamento)).rejects.toMatchObject({ status: 404 });
  });

  it("chave repetida do MESMO lançamento devolve o que já existe; de outro lançamento é 409", async () => {
    const chave = "11111111-1111-4111-8111-111111111111";
    const igual = montar();
    expect((await registrarEntrada(igual.deps, { ...lancamento, chaveIdempotencia: chave })).id).toBe(1);
    const outra = montar({ registrar: vi.fn(async () => movimentacao({ quantidade: 99 })) as never });
    await expect(registrarEntrada(outra.deps, { ...lancamento, chaveIdempotencia: chave })).rejects.toMatchObject({
      status: 409,
      corpo: expect.objectContaining({ error: "CHAVE_IDEMPOTENCIA_REUTILIZADA" }),
    });
  });

  it("duas chaves iguais de itens diferentes ao mesmo tempo: vale a primeira", async () => {
    const chave = "11111111-1111-4111-8111-111111111111";
    const { deps, movimentacoes } = montar({
      registrar: vi.fn(async () => {
        throw new DuplicidadeError("UK_MOV_CHAVE_IDEMPOTENCIA");
      }) as never,
      buscarPorChave: vi.fn(async () => movimentacao()) as never,
    });
    expect((await registrarEntrada(deps, { ...lancamento, chaveIdempotencia: chave })).id).toBe(1);
    expect(movimentacoes.buscarPorChave).toHaveBeenCalledWith("Ana", chave);
  });

  it("erros do banco viram respostas de negócio", async () => {
    const com = (erro: Error) => montar({ registrar: vi.fn(async () => { throw erro; }) as never }).deps;
    await expect(registrarEntrada(com(new ValorForaDoLimiteError()), lancamento)).rejects.toMatchObject({ status: 422, corpo: expect.objectContaining({ error: "VALOR_FORA_DO_LIMITE" }) });
    await expect(registrarEntrada(com(new ReferenciaInvalidaError("FK_MOV_PROJETO")), lancamento)).rejects.toMatchObject({ status: 422, corpo: expect.objectContaining({ error: "PROJETO_INEXISTENTE" }) });
    await expect(registrarEntrada(com(new Error("outro")), lancamento)).rejects.toThrow("outro");
  });
});

describe("listar e resumir", () => {
  it("dia puro vai como dia de calendário; instante vai como instante (ate exclusivo)", async () => {
    const { deps, movimentacoes } = montar();
    await listarMovimentacoes(deps, { de: "2026-10-01", ate: "2026-10-31" }, { page: 1, pageSize: 20 });
    expect(movimentacoes.listar).toHaveBeenCalledWith(expect.objectContaining({ deData: "2026-10-01", ateData: "2026-10-31", de: undefined, ate: undefined }), expect.anything());
    await listarMovimentacoes(deps, { ate: "2026-10-31T10:00:00.000Z" }, { page: 1, pageSize: 20 });
    const filtro = vi.mocked(movimentacoes.listar).mock.calls[1][0] as { ate: Date };
    expect(filtro.ate.toISOString()).toBe("2026-10-31T10:00:00.001Z");
  });

  it("o resumo tem padrões (DIA, GERAL, UTC) e consolida a série", async () => {
    const { deps, movimentacoes } = montar();
    const r = await resumirMovimentacoes(deps, {});
    expect(movimentacoes.resumir).toHaveBeenCalledWith(expect.objectContaining({ agrupar: "DIA", grupo: "GERAL", fusoHorario: "UTC" }));
    expect(r).toMatchObject({ agrupar: "DIA", grupo: "GERAL", lancamentos: { entradas: 0, saidas: 0 } });
  });

  it("histórico de item inexistente é 404", async () => {
    const { deps } = montar({ itemExiste: vi.fn(async () => false) });
    await expect(listarMovimentacoesDoItem(deps, 99, { page: 1, pageSize: 20 })).rejects.toMatchObject({ status: 404 });
  });
});
