import { describe, expect, it } from "vitest";
import { ItemComVariosEnderecosError } from "@/lib/server/dominio/endereco";
import { definirEnderecoDoItem } from "./item-enderecos";
import { registrarNa } from "./movimentacoes";

/**
 * Saldo por endereço sem Oracle: um banco falso mínimo (um item, as linhas de endereço dele e os locais) que casa o
 * SQL por trechos. Cobre as regras que dependem das linhas ZERADAS (S-04) e da alocação da NF-e em item com saldo em
 * vários endereços (S-03).
 */
type Linha = { id: number; localizacaoId: number; quantidade: number; volume: number };

function bancoFalso(item: { quantidade: number; volume: number }, linhas: Array<Omit<Linha, "id">>, inativos: number[] = []) {
  const locais = [
    { localizacao_id: 10, nome: "A", localizacao_pai_id: null, codigo: "A", sistema: 0, ativo: 1 },
    { localizacao_id: 11, nome: "B", localizacao_pai_id: null, codigo: "B", sistema: 0, ativo: 1 },
    { localizacao_id: 12, nome: "C", localizacao_pai_id: null, codigo: "C", sistema: 0, ativo: 1 },
    { localizacao_id: 90, nome: "Sem endereço", localizacao_pai_id: null, codigo: "SEM-END", sistema: 1, ativo: 1 },
    { localizacao_id: 91, nome: "Recebimento", localizacao_pai_id: null, codigo: "RECEB", sistema: 1, ativo: 1 },
  ];
  let seq = 1;
  let rows: Linha[] = linhas.map((l) => ({ id: seq++, ...l }));
  const movs: Array<Record<string, unknown>> = [];
  const sessao = {
    async consultar<T>(sql: string, b: Record<string, unknown> = {}): Promise<T[]> {
      const r = (x: unknown) => x as T[];
      if (sql.includes("FROM LAB_EST_ITEM WHERE ITEM_ID = :itemId FOR UPDATE"))
        return r([{ item_id: 1, codigo: "X", status: "DISPONIVEL", np: null, unidade: "UN", quantidade: item.quantidade, volume: item.volume }]);
      if (sql.includes("FROM LAB_EST_PROJETO WHERE PROJETO_ID")) return r([{ codigo: "P", nome: "Projeto" }]);
      if (sql.includes("AS VINCULADO")) return r([{ vinculado: 1 }]);
      if (sql.includes("WHERE ITEM_ID = :itemId AND PROJETO_ID = :projetoId")) return r([{ quantidade: 0 }]);
      if (sql.includes("FRACIONAVEL")) return r([{ fracionavel: 0 }]);
      if (sql.includes("FROM LAB_EST_ITEM_ENDERECO WHERE ITEM_ID = :itemId ORDER BY LOCALIZACAO_ID"))
        return r([...rows].sort((a, c) => a.localizacaoId - c.localizacaoId).map((l) => ({ id: l.id, localizacao_id: l.localizacaoId, quantidade: l.quantidade, volume: l.volume })));
      if (sql.includes("AS FILHOS")) return r([{ ativo: inativos.includes(Number(b.id)) ? 0 : 1, filhos: 0 }]);
      if (sql.includes("CODIGO = 'SEM-END'")) return r([{ localizacao_id: 90 }]);
      if (sql.includes("CODIGO = 'RECEB'")) return r([{ localizacao_id: 91 }]);
      if (sql.includes("SELECT LOCALIZACAO_ID, NOME, LOCALIZACAO_PAI_ID, CODIGO, SISTEMA, ATIVO FROM LAB_EST_LOCALIZACAO")) return r(locais);
      if (sql.includes("SELECT QUANTIDADE, VOLUME FROM LAB_EST_ITEM")) return r([{ quantidade: item.quantidade, volume: item.volume }]);
      if (sql.includes("WHERE MOV.MOVIMENTACAO_ID = :id")) {
        const m = movs[Number(b.id) - 1];
        return r([{ ...m, movimentacao_id: b.id, item_id: 1, de_projeto: m.deProjeto ? 1 : 0, localizacao_id: m.localizacaoId, localizacao_destino_id: null, item_codigo: "X", data_mov: new Date() }]);
      }
      return r([]);
    },
    async executar(sql: string, b: Record<string, unknown> = {}) {
      if (sql.includes("INSERT INTO LAB_EST_MOVIMENTACAO")) {
        movs.push(b);
        return { linhasAfetadas: 1, saidas: { novoId: movs.length } };
      }
      if (sql.includes("UPDATE LAB_EST_ITEM SET QUANTIDADE")) {
        item.quantidade += Number(b.deltaQuantidade);
        item.volume += Number(b.deltaVolume);
        return { linhasAfetadas: 1, saidas: {} };
      }
      if (sql.includes("UPDATE LAB_EST_ITEM_ENDERECO SET QUANTIDADE")) {
        const l = rows.find((x) => x.localizacaoId === b.localizacaoId);
        if (!l) return { linhasAfetadas: 0, saidas: {} };
        l.quantidade += Number(b.deltaQuantidade);
        l.volume += Number(b.deltaVolume);
        return { linhasAfetadas: 1, saidas: {} };
      }
      if (sql.includes("UPDATE LAB_EST_ITEM_ENDERECO SET LOCALIZACAO_ID")) {
        if (rows.some((x) => x.localizacaoId === b.localizacaoId)) throw new Error("ORA-00001: UK_IEN_ITEM_LOCAL");
        const l = rows.find((x) => x.id === b.id) as Linha;
        l.localizacaoId = Number(b.localizacaoId);
        return { linhasAfetadas: 1, saidas: {} };
      }
      if (sql.includes("DELETE FROM LAB_EST_ITEM_ENDERECO")) {
        const antes = rows.length;
        rows = rows.filter((x) => !(x.id === b.id && x.quantidade === 0 && x.volume === 0));
        return { linhasAfetadas: antes - rows.length, saidas: {} };
      }
      if (sql.includes("INSERT INTO LAB_EST_ITEM_ENDERECO")) {
        if (rows.some((x) => x.localizacaoId === Number(b.localizacaoId))) throw new Error("ORA-00001: UK_IEN_ITEM_LOCAL");
        rows.push({ id: seq++, localizacaoId: Number(b.localizacaoId), quantidade: Number(b.quantidade), volume: Number(b.volume) });
        return { linhasAfetadas: 1, saidas: {} };
      }
      return { linhasAfetadas: 1, saidas: {} };
    },
  };
  const linhasOrdenadas = () => [...rows].sort((a, c) => a.localizacaoId - c.localizacaoId).map(({ localizacaoId, quantidade }) => ({ localizacaoId, quantidade }));
  return { sessao: sessao as never, linhas: linhasOrdenadas, item };
}

const base = { itemId: 1, tipo: "ENTRADA" as const, volume: 0, responsavel: "u", documento: "NF", destino: null, observacao: null, usuario: "u", chaveIdempotencia: null };

describe("definirEnderecoDoItem (S-04: linha zerada não é endereço)", () => {
  it("saldo só em B e linha zerada em A: o item muda para C levando o saldo; a linha zerada sai", async () => {
    const db = bancoFalso({ quantidade: 5, volume: 0 }, [
      { localizacaoId: 10, quantidade: 0, volume: 0 },
      { localizacaoId: 11, quantidade: 5, volume: 0 },
    ]);
    await definirEnderecoDoItem(db.sessao, { itemId: 1, localizacaoId: 12 });
    expect(db.linhas()).toEqual([{ localizacaoId: 12, quantidade: 5 }]);
  });

  it("o destino é o local da linha zerada: o saldo vai para lá sem bater na chave única (item + local)", async () => {
    const db = bancoFalso({ quantidade: 5, volume: 0 }, [
      { localizacaoId: 10, quantidade: 0, volume: 0 },
      { localizacaoId: 11, quantidade: 5, volume: 0 },
    ]);
    await definirEnderecoDoItem(db.sessao, { itemId: 1, localizacaoId: 10 });
    expect(db.linhas()).toEqual([{ localizacaoId: 10, quantidade: 5 }]);
  });

  it("sem saldo em lugar nenhum: fica UMA linha em zero, no destino", async () => {
    const db = bancoFalso({ quantidade: 0, volume: 0 }, [
      { localizacaoId: 10, quantidade: 0, volume: 0 },
      { localizacaoId: 11, quantidade: 0, volume: 0 },
    ]);
    await definirEnderecoDoItem(db.sessao, { itemId: 1, localizacaoId: 12 });
    expect(db.linhas()).toEqual([{ localizacaoId: 12, quantidade: 0 }]);
  });

  it("saldo de verdade em dois endereços continua recusado", async () => {
    const db = bancoFalso({ quantidade: 5, volume: 0 }, [
      { localizacaoId: 10, quantidade: 2, volume: 0 },
      { localizacaoId: 11, quantidade: 3, volume: 0 },
    ]);
    await expect(definirEnderecoDoItem(db.sessao, { itemId: 1, localizacaoId: 12 })).rejects.toBeInstanceOf(ItemComVariosEnderecosError);
  });
});

describe("registrarNa", () => {
  it("S-04: entrada em item com saldo num local inativado e uma linha zerada leva a linha com saldo para o Sem endereço", async () => {
    const db = bancoFalso(
      { quantidade: 4, volume: 0 },
      [
        { localizacaoId: 10, quantidade: 4, volume: 0 },
        { localizacaoId: 11, quantidade: 0, volume: 0 },
      ],
      [10],
    );
    await registrarNa(db.sessao, { ...base, motivo: "COMPRA", quantidade: 2, projetoId: null, deProjeto: false }, () => {});
    expect(db.linhas()).toEqual([{ localizacaoId: 90, quantidade: 6 }]);
  });

  it("S-03: a alocação da NF-e com o endereço da compra (item em 2 endereços) sai de lá, sem ENDERECO_OBRIGATORIO", async () => {
    const db = bancoFalso({ quantidade: 10, volume: 0 }, [
      { localizacaoId: 10, quantidade: 6, volume: 0 },
      { localizacaoId: 11, quantidade: 4, volume: 0 },
    ]);
    const compra = await registrarNa(db.sessao, { ...base, motivo: "COMPRA", quantidade: 2, projetoId: null, receberNoRecebimento: true, deProjeto: false }, () => {});
    expect(compra?.localizacaoId).toBe(10);
    await registrarNa(db.sessao, { ...base, motivo: "ALOCACAO", quantidade: 2, projetoId: 5, receberNoRecebimento: true, deProjeto: true, localizacaoId: compra?.localizacaoId }, () => {});
    expect(db.linhas()).toEqual([
      { localizacaoId: 10, quantidade: 6 },
      { localizacaoId: 11, quantidade: 4 },
    ]);
  });
});
