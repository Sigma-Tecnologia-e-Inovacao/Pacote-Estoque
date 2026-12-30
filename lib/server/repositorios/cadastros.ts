import { DuplicidadeError, UnidadeComQuantidadeFracionadaError } from "@/lib/server/db/erros-oracle";
import { buscaSemAcentoSql, termoDeBusca } from "@/lib/server/db/sem-acento";
import { comTransacao, consultar, executar, saidaNumero, type Sessao } from "@/lib/server/db/transacao";
import type { Cadastro, DefinicaoDeCadastro } from "@/lib/server/dominio/cadastro";
import { SEM_USO } from "@/lib/server/dominio/usos";
import { type ChaveDeUso, usosDe, usosQueries } from "./usos";

/**
 * Acesso às tabelas dos cadastros simples (fabricante, localização, unidade), em SQL
 * direto (porte dos adapters da develop). O nome da tabela e das colunas vem SEMPRE de
 * `CADASTROS` (constantes do código), nunca do cliente.
 */

export interface FiltroDeCadastro {
  ativo?: boolean;
  busca?: string;
}

export interface NovoCadastro {
  nome: string;
  fracionavel?: boolean;
}

export interface AlteracaoDeCadastro {
  nome?: string;
  ativo?: boolean;
  fracionavel?: boolean;
}

/** O que os casos de uso exigem do repositório (e o que os testes substituem). */
export interface RepositorioDeCadastros {
  listar(def: DefinicaoDeCadastro, filtro: FiltroDeCadastro): Promise<Cadastro[]>;
  buscarPorId(def: DefinicaoDeCadastro, id: number): Promise<Cadastro | null>;
  criar(def: DefinicaoDeCadastro, dados: NovoCadastro): Promise<Cadastro>;
  atualizar(def: DefinicaoDeCadastro, id: number, dados: AlteracaoDeCadastro): Promise<Cadastro | null>;
  remover(def: DefinicaoDeCadastro, id: number): Promise<boolean>;
}

const colunas = (def: DefinicaoDeCadastro) =>
  `${def.colunaId}, NOME, ATIVO${def.temFracionavel ? ", FRACIONAVEL" : ""}`;

export const SQL_CADASTRO = {
  listar: (def: DefinicaoDeCadastro, condicoes: string[]) =>
    `SELECT ${colunas(def)} FROM ${def.tabela}${condicoes.length ? ` WHERE ${condicoes.join(" AND ")}` : ""}
      ORDER BY LOWER(NOME) ASC`,
  porId: (def: DefinicaoDeCadastro) => `SELECT ${colunas(def)} FROM ${def.tabela} WHERE ${def.colunaId} = :id`,
  inserir: (def: DefinicaoDeCadastro) =>
    def.temFracionavel
      ? `INSERT INTO ${def.tabela} (NOME, ATIVO, FRACIONAVEL) VALUES (:nome, 1, :fracionavel) RETURNING ${def.colunaId} INTO :novoId`
      : `INSERT INTO ${def.tabela} (NOME, ATIVO) VALUES (:nome, 1) RETURNING ${def.colunaId} INTO :novoId`,
  nomeExistente: (def: DefinicaoDeCadastro) =>
    `SELECT ${def.colunaId} AS ID FROM ${def.tabela} WHERE LOWER(TRIM(NOME)) = LOWER(TRIM(:nome))`,
  excluir: (def: DefinicaoDeCadastro) => `DELETE FROM ${def.tabela} WHERE ${def.colunaId} = :id`,
  /** Renomear também renomeia o texto guardado nos itens (a coluna do item vem da definição). */
  renomearNosItens: (coluna: string) =>
    `UPDATE LAB_EST_ITEM SET ${coluna} = :novo WHERE LOWER(TRIM(${coluna})) = LOWER(TRIM(:antigo))`,
  /** Unidade não volta a "só inteiros" havendo saldo, mínimo ou movimentação fracionados (ADR 0014). */
  temQuantidadeFracionada: `SELECT CASE WHEN
         EXISTS (SELECT 1 FROM LAB_EST_ITEM WHERE LOWER(TRIM(UNIDADE)) = LOWER(TRIM(:nome))
                   AND (QUANTIDADE <> TRUNC(QUANTIDADE) OR ESTOQUE_MINIMO <> TRUNC(ESTOQUE_MINIMO)))
         OR EXISTS (SELECT 1 FROM LAB_EST_MOVIMENTACAO M JOIN LAB_EST_ITEM I ON I.ITEM_ID = M.ITEM_ID
                     WHERE LOWER(TRIM(I.UNIDADE)) = LOWER(TRIM(:nome)) AND M.QUANTIDADE <> TRUNC(M.QUANTIDADE))
       THEN 1 ELSE 0 END AS EXISTE FROM DUAL`,
} as const;

interface Linha {
  [coluna: string]: unknown;
  nome: string;
  ativo: number;
  fracionavel?: number;
}

function paraDominio(def: DefinicaoDeCadastro, linha: Linha, usos = SEM_USO): Cadastro {
  return {
    id: Number(linha[def.colunaId.toLowerCase()]),
    nome: linha.nome,
    ativo: linha.ativo === 1,
    usos,
    ...(def.temFracionavel ? { fracionavel: linha.fracionavel === 1 } : {}),
  };
}

/** Os contadores de uso do cadastro, pela chave que os itens usam (id ou nome em minúsculas). */
async function carregarUsos(def: DefinicaoDeCadastro, leitor: Pick<Sessao, "consultar">): Promise<Map<ChaveDeUso, ReturnType<typeof usosDe>>> {
  switch (def.tipo) {
    case "fabricante":
      return usosQueries.fabricantes(leitor);
    case "localizacao":
      return usosQueries.localizacoes(leitor);
    case "unidade":
      return usosQueries.unidades(leitor);
  }
}

/** Os itens guardam o nome em texto: a chave do uso é o nome aparado e em minúsculas. */
const chaveDoUso = (nome: string): ChaveDeUso => nome.trim().toLowerCase();

/** Pré-checagem amigável; o índice único em LOWER(NOME) é a garantia de verdade. */
async function garantirNomeLivre(
  def: DefinicaoDeCadastro,
  nome: string,
  leitor: Pick<Sessao, "consultar">,
  ignorarId?: number,
): Promise<void> {
  const [existente] = await leitor.consultar<{ id: number }>(SQL_CADASTRO.nomeExistente(def), { nome });
  if (existente && existente.id !== ignorarId) throw new DuplicidadeError(def.duplicada.constraint);
}

export const repositorioDeCadastros: RepositorioDeCadastros = {
  async listar(def, filtro) {
    const condicoes: string[] = [];
    const binds: Record<string, unknown> = {};
    if (filtro.ativo !== undefined) {
      condicoes.push("ATIVO = :ativo");
      binds.ativo = filtro.ativo;
    }
    if (filtro.busca?.trim()) {
      condicoes.push(buscaSemAcentoSql("NOME"));
      binds.busca = termoDeBusca(filtro.busca);
    }
    const [linhas, usos] = await Promise.all([
      consultar<Linha>(SQL_CADASTRO.listar(def, condicoes), binds),
      carregarUsos(def, { consultar }),
    ]);
    return linhas.map((l) => {
      return paraDominio(def, l, usosDe(usos, chaveDoUso(l.nome)));
    });
  },

  async buscarPorId(def, id) {
    const [linha] = await consultar<Linha>(SQL_CADASTRO.porId(def), { id });
    if (!linha) return null;
    const usos = await carregarUsos(def, { consultar });
    return paraDominio(def, linha, usosDe(usos, chaveDoUso(linha.nome)));
  },

  async criar(def, dados) {
    await garantirNomeLivre(def, dados.nome, { consultar });
    const { saidas } = await executar(SQL_CADASTRO.inserir(def), {
      nome: dados.nome,
      ...(def.temFracionavel ? { fracionavel: dados.fracionavel ?? false } : {}),
      novoId: saidaNumero(),
    });
    const criado = await this.buscarPorId(def, Number(saidas.novoId));
    if (!criado) throw new Error(`${def.rotulo} recém-criada não encontrada.`);
    return criado;
  },

  /**
   * Renomear fabricante, localização ou unidade também renomeia o texto nos itens que usam o nome
   * antigo, NA MESMA TRANSAÇÃO (os itens guardam o nome como texto). As colunas de auditoria dos
   * itens ficam como estão: é manutenção de cadastro, não edição de uma pessoa.
   */
  async atualizar(def, id, dados) {
    const atual = await this.buscarPorId(def, id);
    if (!atual) return null;
    await comTransacao(async (sessao) => {
      const sets: string[] = [];
      const binds: Record<string, unknown> = { id };
      if (dados.nome !== undefined) {
        await garantirNomeLivre(def, dados.nome, sessao, id);
        sets.push("NOME = :nome");
        binds.nome = dados.nome;
      }
      if (dados.ativo !== undefined) {
        sets.push("ATIVO = :ativo");
        binds.ativo = dados.ativo;
      }
      if (def.temFracionavel && dados.fracionavel !== undefined) {
        if (!dados.fracionavel && atual.fracionavel) {
          const [{ existe }] = await sessao.consultar<{ existe: number }>(SQL_CADASTRO.temQuantidadeFracionada, { nome: atual.nome });
          if (existe === 1) throw new UnidadeComQuantidadeFracionadaError(atual.nome);
        }
        sets.push("FRACIONAVEL = :fracionavel");
        binds.fracionavel = dados.fracionavel;
      }
      if (sets.length) {
        await sessao.executar(`UPDATE ${def.tabela} SET ${sets.join(", ")} WHERE ${def.colunaId} = :id`, binds);
      }
      if (dados.nome !== undefined && dados.nome !== atual.nome) {
        await sessao.executar(SQL_CADASTRO.renomearNosItens(def.colunaDoItem), { novo: dados.nome, antigo: atual.nome });
      }
    });
    return this.buscarPorId(def, id);
  },

  async remover(def, id) {
    const { linhasAfetadas } = await executar(SQL_CADASTRO.excluir(def), { id });
    return linhasAfetadas > 0;
  },
};
