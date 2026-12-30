import { DuplicidadeError } from "@/lib/server/db/erros-oracle";
import { buscaSemAcentoSql, termoDeBusca } from "@/lib/server/db/sem-acento";
import { consultar, executar, saidaNumero } from "@/lib/server/db/transacao";
import type { Perfil } from "@/lib/server/dominio/perfil";
import { Usuario } from "@/lib/server/dominio/usuario";
import { usosDe, usosQueries } from "./usos";

/**
 * Acesso a LAB_EST_USUARIO (porte de `usuario-repository.adapter.ts` da develop, em SQL direto).
 * É a única camada que conhece as colunas; o resto do servidor recebe `Usuario`.
 */

export interface FiltroDeUsuario {
  ativo?: boolean;
  busca?: string;
}

export interface NovoUsuario {
  nome: string;
  email: string;
  profissao: string | null;
  perfil: Perfil;
  senhaHash: string;
}

export interface AlteracaoDeUsuario {
  nome?: string;
  ativo?: boolean;
  email?: string;
  profissao?: string | null;
  perfil?: Perfil;
  senhaHash?: string;
}

export interface CredenciaisDoUsuario {
  usuario: Usuario;
  senhaHash: string;
}

/** O que os casos de uso exigem do repositório (e o que os testes substituem). */
export interface RepositorioDeUsuarios {
  listar(filtro: FiltroDeUsuario): Promise<Usuario[]>;
  buscarPorId(id: number): Promise<Usuario | null>;
  buscarCredenciaisPorEmail(email: string): Promise<CredenciaisDoUsuario | null>;
  buscarCredenciaisPorId(id: number): Promise<CredenciaisDoUsuario | null>;
  contarAdminsAtivos(exceto?: number): Promise<number>;
  criar(dados: NovoUsuario): Promise<Usuario>;
  atualizar(id: number, dados: AlteracaoDeUsuario): Promise<Usuario | null>;
  remover(id: number): Promise<boolean>;
}

const COLUNAS = "USUARIO_ID, NOME, ATIVO, EMAIL, PROFISSAO, PERFIL";

export const SQL_USUARIOS = {
  listar: (condicoes: string[]) =>
    `SELECT ${COLUNAS} FROM LAB_EST_USUARIO${condicoes.length ? ` WHERE ${condicoes.join(" AND ")}` : ""} ORDER BY LOWER(NOME)`,
  porId: `SELECT ${COLUNAS} FROM LAB_EST_USUARIO WHERE USUARIO_ID = :id`,
  credenciaisPorEmail: `SELECT ${COLUNAS}, SENHA_HASH FROM LAB_EST_USUARIO WHERE LOWER(EMAIL) = LOWER(:email)`,
  credenciaisPorId: `SELECT ${COLUNAS}, SENHA_HASH FROM LAB_EST_USUARIO WHERE USUARIO_ID = :id`,
  contarAdmins: (comExceto: boolean) =>
    `SELECT COUNT(*) AS N FROM LAB_EST_USUARIO
      WHERE PERFIL = 'ADMIN' AND ATIVO = 1 AND EMAIL IS NOT NULL${comExceto ? " AND USUARIO_ID <> :exceto" : ""}`,
  inserir: `INSERT INTO LAB_EST_USUARIO (NOME, ATIVO, EMAIL, PROFISSAO, PERFIL, SENHA_HASH)
     VALUES (:nome, 1, :email, :profissao, :perfil, :senhaHash)
     RETURNING USUARIO_ID INTO :novoId`,
  excluir: `DELETE FROM LAB_EST_USUARIO WHERE USUARIO_ID = :id`,
  nomeExistente: `SELECT USUARIO_ID FROM LAB_EST_USUARIO WHERE LOWER(NOME) = LOWER(:nome)`,
  emailExistente: `SELECT USUARIO_ID FROM LAB_EST_USUARIO WHERE LOWER(EMAIL) = LOWER(:email)`,
} as const;

/** Colunas que o PATCH pode mexer (lista branca: o nome da coluna nunca vem do cliente). */
const COLUNAS_ALTERAVEIS: Record<keyof AlteracaoDeUsuario, string> = {
  nome: "NOME",
  ativo: "ATIVO",
  email: "EMAIL",
  profissao: "PROFISSAO",
  perfil: "PERFIL",
  senhaHash: "SENHA_HASH",
};

/** O UPDATE só com os campos enviados (`undefined` = não mexe; `null` limpa). */
export function montarUpdateDeUsuario(
  id: number,
  dados: AlteracaoDeUsuario,
): { sql: string; binds: Record<string, unknown> } | null {
  const atribuicoes: string[] = [];
  const binds: Record<string, unknown> = { id };
  for (const [campo, coluna] of Object.entries(COLUNAS_ALTERAVEIS)) {
    const valor = dados[campo as keyof AlteracaoDeUsuario];
    if (valor === undefined) continue;
    atribuicoes.push(`${coluna} = :${campo}`);
    binds[campo] = valor;
  }
  if (atribuicoes.length === 0) return null;
  return { sql: `UPDATE LAB_EST_USUARIO SET ${atribuicoes.join(", ")} WHERE USUARIO_ID = :id`, binds };
}

interface Linha {
  usuario_id: number;
  nome: string;
  ativo: number;
  email: string | null;
  profissao: string | null;
  perfil: string;
  senha_hash?: string | null;
}

function paraDominio(linha: Linha, usos?: ReturnType<typeof usosDe>): Usuario {
  return new Usuario(
    linha.usuario_id,
    linha.nome,
    linha.ativo === 1,
    usos,
    linha.email,
    linha.profissao,
    linha.perfil as Perfil,
  );
}

const chaveDeNome = (nome: string) => nome.trim().toLowerCase();

/** Pré-checagem amigável; os índices únicos em LOWER(...) são a garantia de verdade. */
async function garantirLivre(nome: string | undefined, email: string | undefined, ignorarId?: number): Promise<void> {
  if (nome !== undefined) {
    const [existente] = await consultar<{ usuario_id: number }>(SQL_USUARIOS.nomeExistente, { nome });
    if (existente && existente.usuario_id !== ignorarId) throw new DuplicidadeError("UK_USU_NOME_LOWER");
  }
  if (email !== undefined) {
    const [existente] = await consultar<{ usuario_id: number }>(SQL_USUARIOS.emailExistente, { email });
    if (existente && existente.usuario_id !== ignorarId) throw new DuplicidadeError("UK_USU_EMAIL_LOWER");
  }
}

export const repositorioDeUsuarios: RepositorioDeUsuarios = {
  async listar(filtro) {
    const condicoes: string[] = [];
    const binds: Record<string, unknown> = {};
    if (filtro.ativo !== undefined) {
      condicoes.push("ATIVO = :ativo");
      binds.ativo = filtro.ativo;
    }
    if (filtro.busca?.trim()) {
      condicoes.push(`(${buscaSemAcentoSql("NOME")} OR ${buscaSemAcentoSql("EMAIL")})`);
      binds.busca = termoDeBusca(filtro.busca);
    }
    const [linhas, usos] = await Promise.all([
      consultar<Linha>(SQL_USUARIOS.listar(condicoes), binds),
      usosQueries.usuarios(),
    ]);
    return linhas.map((l) => paraDominio(l, usosDe(usos, chaveDeNome(l.nome))));
  },

  async buscarPorId(id) {
    const [linha] = await consultar<Linha>(SQL_USUARIOS.porId, { id });
    if (!linha) return null;
    const usos = await usosQueries.usuarios();
    return paraDominio(linha, usosDe(usos, chaveDeNome(linha.nome)));
  },

  async buscarCredenciaisPorEmail(email) {
    const [linha] = await consultar<Linha>(SQL_USUARIOS.credenciaisPorEmail, { email });
    return linha?.senha_hash ? { usuario: paraDominio(linha), senhaHash: linha.senha_hash } : null;
  },

  async buscarCredenciaisPorId(id) {
    const [linha] = await consultar<Linha>(SQL_USUARIOS.credenciaisPorId, { id });
    return linha?.senha_hash ? { usuario: paraDominio(linha), senhaHash: linha.senha_hash } : null;
  },

  async contarAdminsAtivos(exceto) {
    const [linha] = await consultar<{ n: number }>(
      SQL_USUARIOS.contarAdmins(exceto !== undefined),
      exceto !== undefined ? { exceto } : {},
    );
    return linha?.n ?? 0;
  },

  async criar(dados) {
    await garantirLivre(dados.nome, dados.email);
    const { saidas } = await executar(SQL_USUARIOS.inserir, {
      nome: dados.nome,
      email: dados.email,
      profissao: dados.profissao,
      perfil: dados.perfil,
      senhaHash: dados.senhaHash,
      novoId: saidaNumero(),
    });
    const criado = await this.buscarPorId(Number(saidas.novoId));
    if (!criado) throw new Error("Usuário recém-criado não encontrado.");
    return criado;
  },

  async atualizar(id, dados) {
    if (!(await this.buscarPorId(id))) return null;
    await garantirLivre(dados.nome, dados.email, id);
    const update = montarUpdateDeUsuario(id, dados);
    if (update) await executar(update.sql, update.binds);
    return this.buscarPorId(id);
  },

  async remover(id) {
    const { linhasAfetadas } = await executar(SQL_USUARIOS.excluir, { id });
    return linhasAfetadas > 0;
  },
};
