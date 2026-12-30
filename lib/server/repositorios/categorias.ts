import { DuplicidadeError } from "@/lib/server/db/erros-oracle";
import { buscaSemAcentoSql, termoDeBusca } from "@/lib/server/db/sem-acento";
import { consultar, executar, saidaNumero } from "@/lib/server/db/transacao";
import type { Categoria, UsoDaCategoria } from "@/lib/server/dominio/categoria";
import { usosDe, usosQueries } from "./usos";

/**
 * Acesso a LAB_EST_CATEGORIA, com as colunas do catálogo (SLUG e USO) que o banco já tem (ADR 0024
 * da mesclagem). Porte do adapter da mesclagem anterior, em SQL direto.
 */

export interface FiltroDeCategoria {
  ativo?: boolean;
  busca?: string;
  /** ITEM traz ITEM e AMBOS; EQUIPAMENTO traz EQUIPAMENTO e AMBOS; AMBOS traz só AMBOS. */
  uso?: UsoDaCategoria;
}

export interface NovaCategoria {
  nome: string;
  slug: string;
  uso: UsoDaCategoria;
}

export interface AlteracaoDeCategoria {
  nome?: string;
  ativo?: boolean;
  slug?: string;
  uso?: UsoDaCategoria;
}

export interface RepositorioDeCategorias {
  listar(filtro: FiltroDeCategoria): Promise<Categoria[]>;
  buscarPorId(id: number): Promise<Categoria | null>;
  slugExiste(slug: string, ignorarId?: number): Promise<boolean>;
  criar(dados: NovaCategoria): Promise<Categoria>;
  atualizar(id: number, dados: AlteracaoDeCategoria): Promise<Categoria | null>;
  remover(id: number): Promise<boolean>;
}

const COLUNAS = "CATEGORIA_ID, NOME, ATIVO, SLUG, USO, DTHR_INCLUSAO";

export const SQL_CATEGORIA = {
  listar: (condicoes: string[]) =>
    `SELECT ${COLUNAS} FROM LAB_EST_CATEGORIA${condicoes.length ? ` WHERE ${condicoes.join(" AND ")}` : ""} ORDER BY NOME ASC`,
  porId: `SELECT ${COLUNAS} FROM LAB_EST_CATEGORIA WHERE CATEGORIA_ID = :id`,
  slugExiste: `SELECT COUNT(*) AS N FROM LAB_EST_CATEGORIA WHERE LOWER(SLUG) = LOWER(:slug)`,
  slugExisteExceto: `SELECT COUNT(*) AS N FROM LAB_EST_CATEGORIA WHERE LOWER(SLUG) = LOWER(:slug) AND CATEGORIA_ID <> :ignorarId`,
  inserir: `INSERT INTO LAB_EST_CATEGORIA (NOME, ATIVO, SLUG, USO) VALUES (:nome, 1, :slug, :uso) RETURNING CATEGORIA_ID INTO :novoId`,
  nomeExistente: `SELECT CATEGORIA_ID FROM LAB_EST_CATEGORIA WHERE LOWER(TRIM(NOME)) = LOWER(TRIM(:nome))`,
  excluir: `DELETE FROM LAB_EST_CATEGORIA WHERE CATEGORIA_ID = :id`,
  /** Dos itens que usam a categoria, quantos são equipamentos do catálogo. */
  equipamentos: `SELECT ITM.CATEGORIA_ID AS CHAVE, COUNT(*) AS N
         FROM LAB_EST_ITEM ITM
        WHERE ITM.NO_CATALOGO = 1
        GROUP BY ITM.CATEGORIA_ID`,
} as const;

/** Colunas que o PATCH pode mexer (lista branca). */
const COLUNAS_ALTERAVEIS: Record<keyof AlteracaoDeCategoria, string> = {
  nome: "NOME",
  ativo: "ATIVO",
  slug: "SLUG",
  uso: "USO",
};

export function montarUpdateDeCategoria(
  id: number,
  dados: AlteracaoDeCategoria,
): { sql: string; binds: Record<string, unknown> } | null {
  const atribuicoes: string[] = [];
  const binds: Record<string, unknown> = { id };
  for (const [campo, coluna] of Object.entries(COLUNAS_ALTERAVEIS)) {
    const valor = dados[campo as keyof AlteracaoDeCategoria];
    if (valor === undefined) continue;
    atribuicoes.push(`${coluna} = :${campo}`);
    binds[campo] = valor;
  }
  if (atribuicoes.length === 0) return null;
  return { sql: `UPDATE LAB_EST_CATEGORIA SET ${atribuicoes.join(", ")} WHERE CATEGORIA_ID = :id`, binds };
}

/** Os usos de categoria que o filtro `uso` aceita. */
export const usosQueOFiltroAceita = (uso: UsoDaCategoria): UsoDaCategoria[] => (uso === "AMBOS" ? ["AMBOS"] : [uso, "AMBOS"]);

interface Linha {
  categoria_id: number;
  nome: string;
  ativo: number;
  slug: string;
  uso: string;
  dthr_inclusao: Date | null;
}

const paraDominio = (l: Linha, usos?: Categoria["usos"], equipamentos = 0): Categoria => ({
  id: l.categoria_id,
  nome: l.nome,
  ativo: l.ativo === 1,
  usos: usos ?? { itens: 0, movimentacoes: 0 },
  slug: l.slug,
  uso: l.uso as UsoDaCategoria,
  equipamentos,
  criadoEm: l.dthr_inclusao ?? null,
});

async function equipamentosPorCategoria(): Promise<Map<number, number>> {
  const linhas = await consultar<{ chave: number | null; n: number }>(SQL_CATEGORIA.equipamentos);
  return new Map(linhas.filter((l) => l.chave !== null).map((l) => [Number(l.chave), l.n]));
}

/** Pré-checagem amigável; o índice único em LOWER(TRIM(NOME)) é a garantia de verdade. */
async function garantirNomeLivre(nome: string, ignorarId?: number): Promise<void> {
  const [existente] = await consultar<{ categoria_id: number }>(SQL_CATEGORIA.nomeExistente, { nome });
  if (existente && existente.categoria_id !== ignorarId) throw new DuplicidadeError("UK_CAT_NOME_LOWER");
}

export const repositorioDeCategorias: RepositorioDeCategorias = {
  async listar(filtro) {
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
    if (filtro.uso) {
      const usos = usosQueOFiltroAceita(filtro.uso);
      condicoes.push(`USO IN (${usos.map((_, i) => `:uso${i}`).join(", ")})`);
      usos.forEach((u, i) => (binds[`uso${i}`] = u));
    }
    const [linhas, usos, equipamentos] = await Promise.all([
      consultar<Linha>(SQL_CATEGORIA.listar(condicoes), binds),
      usosQueries.categorias(),
      equipamentosPorCategoria(),
    ]);
    return linhas.map((l) => paraDominio(l, usosDe(usos, l.categoria_id), equipamentos.get(l.categoria_id) ?? 0));
  },

  async buscarPorId(id) {
    const [linha] = await consultar<Linha>(SQL_CATEGORIA.porId, { id });
    if (!linha) return null;
    const [usos, equipamentos] = await Promise.all([usosQueries.categorias(), equipamentosPorCategoria()]);
    return paraDominio(linha, usosDe(usos, id), equipamentos.get(id) ?? 0);
  },

  async slugExiste(slug, ignorarId) {
    const [linha] =
      ignorarId === undefined
        ? await consultar<{ n: number }>(SQL_CATEGORIA.slugExiste, { slug })
        : await consultar<{ n: number }>(SQL_CATEGORIA.slugExisteExceto, { slug, ignorarId });
    return Number(linha?.n ?? 0) > 0;
  },

  async criar(dados) {
    await garantirNomeLivre(dados.nome);
    const { saidas } = await executar(SQL_CATEGORIA.inserir, { ...dados, novoId: saidaNumero() });
    const criada = await this.buscarPorId(Number(saidas.novoId));
    if (!criada) throw new Error("Categoria recém-criada não encontrada.");
    return criada;
  },

  async atualizar(id, dados) {
    if (!(await this.buscarPorId(id))) return null;
    if (dados.nome !== undefined) await garantirNomeLivre(dados.nome, id);
    const update = montarUpdateDeCategoria(id, dados);
    if (update) await executar(update.sql, update.binds);
    return this.buscarPorId(id);
  },

  async remover(id) {
    const { linhasAfetadas } = await executar(SQL_CATEGORIA.excluir, { id });
    return linhasAfetadas > 0;
  },
};
