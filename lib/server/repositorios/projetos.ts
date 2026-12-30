import { DuplicidadeError } from "@/lib/server/db/erros-oracle";
import { buscaSemAcentoSql, termoDeBusca } from "@/lib/server/db/sem-acento";
import { consultar, executar, saidaNumero } from "@/lib/server/db/transacao";
import type { Projeto } from "@/lib/server/dominio/cadastro";
import { usosDe, usosQueries } from "./usos";

/** Acesso a LAB_EST_PROJETO (porte de `projeto-repository.adapter.ts` da develop, em SQL direto). */

export interface FiltroDeProjeto {
  ativo?: boolean;
  busca?: string;
}

export interface NovoProjeto {
  codigo: string;
  nome: string;
  responsavel: string | null;
}

export interface AlteracaoDeProjeto {
  codigo?: string;
  nome?: string;
  responsavel?: string | null;
  ativo?: boolean;
}

export interface RepositorioDeProjetos {
  listar(filtro: FiltroDeProjeto): Promise<Projeto[]>;
  buscarPorId(id: number): Promise<Projeto | null>;
  criar(dados: NovoProjeto): Promise<Projeto>;
  atualizar(id: number, dados: AlteracaoDeProjeto): Promise<Projeto | null>;
  remover(id: number): Promise<boolean>;
}

const COLUNAS = "PROJETO_ID, CODIGO, NOME, RESPONSAVEL, ATIVO";

export const SQL_PROJETO = {
  listar: (condicoes: string[]) =>
    `SELECT ${COLUNAS} FROM LAB_EST_PROJETO${condicoes.length ? ` WHERE ${condicoes.join(" AND ")}` : ""} ORDER BY CODIGO ASC`,
  porId: `SELECT ${COLUNAS} FROM LAB_EST_PROJETO WHERE PROJETO_ID = :id`,
  inserir: `INSERT INTO LAB_EST_PROJETO (CODIGO, NOME, RESPONSAVEL, ATIVO)
     VALUES (:codigo, :nome, :responsavel, 1) RETURNING PROJETO_ID INTO :novoId`,
  excluir: `DELETE FROM LAB_EST_PROJETO WHERE PROJETO_ID = :id`,
} as const;

/** Colunas que o PATCH pode mexer (lista branca). */
const COLUNAS_ALTERAVEIS: Record<keyof AlteracaoDeProjeto, string> = {
  codigo: "CODIGO",
  nome: "NOME",
  responsavel: "RESPONSAVEL",
  ativo: "ATIVO",
};

export function montarUpdateDeProjeto(
  id: number,
  dados: AlteracaoDeProjeto,
): { sql: string; binds: Record<string, unknown> } | null {
  const atribuicoes: string[] = [];
  const binds: Record<string, unknown> = { id };
  for (const [campo, coluna] of Object.entries(COLUNAS_ALTERAVEIS)) {
    const valor = dados[campo as keyof AlteracaoDeProjeto];
    if (valor === undefined) continue;
    atribuicoes.push(`${coluna} = :${campo}`);
    binds[campo] = valor;
  }
  if (atribuicoes.length === 0) return null;
  return { sql: `UPDATE LAB_EST_PROJETO SET ${atribuicoes.join(", ")} WHERE PROJETO_ID = :id`, binds };
}

interface Linha {
  projeto_id: number;
  codigo: string;
  nome: string;
  responsavel: string | null;
  ativo: number;
}

const paraDominio = (l: Linha, usos?: Projeto["usos"]): Projeto => ({
  id: l.projeto_id,
  codigo: l.codigo,
  nome: l.nome,
  responsavel: l.responsavel,
  ativo: l.ativo === 1,
  usos: usos ?? { itens: 0, movimentacoes: 0 },
});

/** Código e nome são únicos sem diferenciar maiúsculas nem espaços das pontas; o índice é a garantia. */
async function garantirLivre(codigo: string | undefined, nome: string | undefined, ignorarId?: number): Promise<void> {
  if (codigo !== undefined) {
    const [existente] = await consultar<{ projeto_id: number }>(
      "SELECT PROJETO_ID FROM LAB_EST_PROJETO WHERE LOWER(TRIM(CODIGO)) = LOWER(TRIM(:codigo))",
      { codigo },
    );
    if (existente && existente.projeto_id !== ignorarId) throw new DuplicidadeError("UK_PRJ_CODIGO_LOWER");
  }
  if (nome !== undefined) {
    const [existente] = await consultar<{ projeto_id: number }>(
      "SELECT PROJETO_ID FROM LAB_EST_PROJETO WHERE LOWER(TRIM(NOME)) = LOWER(TRIM(:nome))",
      { nome },
    );
    if (existente && existente.projeto_id !== ignorarId) throw new DuplicidadeError("UK_PRJ_NOME_LOWER");
  }
}

export const repositorioDeProjetos: RepositorioDeProjetos = {
  async listar(filtro) {
    const condicoes: string[] = [];
    const binds: Record<string, unknown> = {};
    if (filtro.ativo !== undefined) {
      condicoes.push("ATIVO = :ativo");
      binds.ativo = filtro.ativo;
    }
    if (filtro.busca?.trim()) {
      condicoes.push(`(${buscaSemAcentoSql("CODIGO")} OR ${buscaSemAcentoSql("NOME")} OR ${buscaSemAcentoSql("RESPONSAVEL")})`);
      binds.busca = termoDeBusca(filtro.busca);
    }
    const [linhas, usos] = await Promise.all([consultar<Linha>(SQL_PROJETO.listar(condicoes), binds), usosQueries.projetos()]);
    return linhas.map((l) => paraDominio(l, usosDe(usos, l.projeto_id)));
  },

  async buscarPorId(id) {
    const [linha] = await consultar<Linha>(SQL_PROJETO.porId, { id });
    if (!linha) return null;
    return paraDominio(linha, usosDe(await usosQueries.projetos(), id));
  },

  async criar(dados) {
    await garantirLivre(dados.codigo, dados.nome);
    const { saidas } = await executar(SQL_PROJETO.inserir, { ...dados, novoId: saidaNumero() });
    const criado = await this.buscarPorId(Number(saidas.novoId));
    if (!criado) throw new Error("Projeto recém-criado não encontrado.");
    return criado;
  },

  async atualizar(id, dados) {
    if (!(await this.buscarPorId(id))) return null;
    await garantirLivre(dados.codigo, dados.nome, id);
    const update = montarUpdateDeProjeto(id, dados);
    if (update) await executar(update.sql, update.binds);
    return this.buscarPorId(id);
  },

  async remover(id) {
    const { linhasAfetadas } = await executar(SQL_PROJETO.excluir, { id });
    return linhasAfetadas > 0;
  },
};
