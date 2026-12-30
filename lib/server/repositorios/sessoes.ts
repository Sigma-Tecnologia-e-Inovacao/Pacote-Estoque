import { consultar, executar } from "@/lib/server/db/transacao";
import type { Perfil } from "@/lib/server/dominio/perfil";
import { Usuario } from "@/lib/server/dominio/usuario";

/**
 * Sessões de login abertas (LAB_EST_SESSAO). Só o hash (SHA-256) do token é guardado: uma cópia
 * do banco não serve para assumir uma sessão.
 */

export interface RepositorioDeSessoes {
  criar(dados: { usuarioId: number; tokenHash: string; expiraEm: Date }): Promise<void>;
  /** O usuário ATIVO de uma sessão válida (não vencida), ou null. */
  buscarUsuarioPorToken(tokenHash: string): Promise<Usuario | null>;
  remover(tokenHash: string): Promise<void>;
  removerDoUsuario(usuarioId: number): Promise<void>;
  /** Encerra todas as sessões do usuário, menos a deste hash. */
  removerDoUsuarioExceto(usuarioId: number, tokenHash: string): Promise<void>;
  removerVencidas(): Promise<void>;
}

export const SQL_SESSOES = {
  criar: `INSERT INTO LAB_EST_SESSAO (USUARIO_ID, TOKEN_HASH, EXPIRA_EM) VALUES (:usuarioId, :tokenHash, :expiraEm)`,
  usuarioPorToken: `SELECT U.USUARIO_ID, U.NOME, U.ATIVO, U.EMAIL, U.PROFISSAO, U.PERFIL
       FROM LAB_EST_USUARIO U
       JOIN LAB_EST_SESSAO S ON S.USUARIO_ID = U.USUARIO_ID
      WHERE S.TOKEN_HASH = :tokenHash
        AND S.EXPIRA_EM > SYSTIMESTAMP
        AND U.ATIVO = 1`,
  remover: `DELETE FROM LAB_EST_SESSAO WHERE TOKEN_HASH = :tokenHash`,
  removerDoUsuario: `DELETE FROM LAB_EST_SESSAO WHERE USUARIO_ID = :usuarioId`,
  removerDoUsuarioExceto: `DELETE FROM LAB_EST_SESSAO WHERE USUARIO_ID = :usuarioId AND TOKEN_HASH <> :tokenHash`,
  removerVencidas: `DELETE FROM LAB_EST_SESSAO WHERE EXPIRA_EM <= SYSTIMESTAMP`,
} as const;

interface LinhaDeUsuario {
  usuario_id: number;
  nome: string;
  ativo: number;
  email: string | null;
  profissao: string | null;
  perfil: string;
}

export const repositorioDeSessoes: RepositorioDeSessoes = {
  async criar(dados) {
    await executar(SQL_SESSOES.criar, dados);
  },

  async buscarUsuarioPorToken(tokenHash) {
    const [l] = await consultar<LinhaDeUsuario>(SQL_SESSOES.usuarioPorToken, { tokenHash });
    return l
      ? new Usuario(l.usuario_id, l.nome, l.ativo === 1, undefined, l.email, l.profissao, l.perfil as Perfil)
      : null;
  },

  async remover(tokenHash) {
    await executar(SQL_SESSOES.remover, { tokenHash });
  },

  async removerDoUsuario(usuarioId) {
    await executar(SQL_SESSOES.removerDoUsuario, { usuarioId });
  },

  async removerDoUsuarioExceto(usuarioId, tokenHash) {
    await executar(SQL_SESSOES.removerDoUsuarioExceto, { usuarioId, tokenHash });
  },

  async removerVencidas() {
    await executar(SQL_SESSOES.removerVencidas);
  },
};
