import "server-only";

import oracledb from "oracledb";
import { type Binds, linhasEmMinusculas, prepararBinds } from "./consulta";
import { AtorDaRequisicao } from "@/lib/server/auditoria/ator";
import { loginDoUsuario } from "@/lib/server/dominio/login";
import { traduzirErroOracle } from "./erros-oracle";
import { obterPool } from "./pool";

/**
 * lib/server/db/transacao.ts
 * Os três helpers de acesso ao banco: `consultar`, `executar` e `comTransacao`.
 *
 * Regras (as mesmas da develop):
 *  - binds sempre nomeados e nunca valor concatenado no SQL; strings saem em ISO-8859-1;
 *  - os repositórios recebem a `Sessao` da transação e nunca abrem conexão por conta própria;
 *  - erros ORA- conhecidos chegam ao domínio já traduzidos (DuplicidadeError etc.), também
 *    quando acontecem DENTRO de uma transação, para o caso de uso poder tratá-los e seguir;
 *  - qualquer falha dentro de `comTransacao` desfaz tudo (rollback) e relança.
 */

/** Resultado de um comando que não é SELECT. */
export interface ResultadoExecucao {
  linhasAfetadas: number;
  /** Binds de saída (`RETURNING ... INTO :nome`), já com o primeiro valor de cada lista. */
  saidas: Record<string, unknown>;
}

/** O que um repositório enxerga: consulta e execução na MESMA conexão (e transação). */
export interface Sessao {
  consultar<T = Record<string, unknown>>(sql: string, binds?: Binds): Promise<T[]>;
  executar(sql: string, binds?: Binds): Promise<ResultadoExecucao>;
}

/** Bind de saída numérico, para `INSERT ... RETURNING ID INTO :novoId`. */
export const saidaNumero = (): oracledb.BindParameter => ({
  dir: oracledb.BIND_OUT,
  type: oracledb.NUMBER,
});

/** Bind de saída de texto, com o tamanho máximo esperado. */
export const saidaTexto = (tamanhoMax: number): oracledb.BindParameter => ({
  dir: oracledb.BIND_OUT,
  type: oracledb.STRING,
  maxSize: tamanhoMax,
});

function primeiroValor(saida: unknown): unknown {
  return Array.isArray(saida) ? saida[0] : saida;
}

function criarSessao(conexao: oracledb.Connection, autoCommit: boolean): Sessao {
  return {
    async consultar<T>(sql: string, binds: Binds = {}): Promise<T[]> {
      try {
        const resultado = await conexao.execute<Record<string, unknown>>(sql, prepararBinds(binds) as oracledb.BindParameters, {
          outFormat: oracledb.OUT_FORMAT_OBJECT,
          autoCommit: false,
        });
        return linhasEmMinusculas<T>(resultado.rows);
      } catch (erro) {
        throw traduzirErroOracle(erro);
      }
    },
    async executar(sql: string, binds: Binds = {}): Promise<ResultadoExecucao> {
      try {
        const resultado = await conexao.execute(sql, prepararBinds(binds) as oracledb.BindParameters, { autoCommit });
        const saidas: Record<string, unknown> = {};
        if (resultado.outBinds && !Array.isArray(resultado.outBinds)) {
          for (const [nome, valor] of Object.entries(resultado.outBinds as Record<string, unknown>)) {
            saidas[nome] = primeiroValor(valor);
          }
        }
        return { linhasAfetadas: resultado.rowsAffected ?? 0, saidas };
      } catch (erro) {
        throw traduzirErroOracle(erro);
      }
    },
  };
}

/**
 * Conexão do pool pronta para uso, em nome de QUEM está fazendo a requisição (ADR 0017).
 *
 * Os gatilhos de auditoria de toda tabela (`TRG_BIU_*_TRANSACAO`) preenchem USUARIO_INCLUSAO e
 * USUARIO_ALTERACAO com `NVL(v('APP_USER'), CLIENT_IDENTIFIER, USER)`, e o pool é compartilhado:
 * toda conexão emprestada recebe aqui o login do usuário da requisição (`clientId` vai junto com
 * a próxima chamada ao banco, sem ida e volta extra). Sem requisição (login, scripts) o
 * identificador é LIMPO, porque uma conexão devolvida ao pool guarda o do usuário anterior e a
 * gravação seria atribuída à pessoa errada; o gatilho então cai para o usuário do schema.
 *
 * O ator é lido ANTES de pedir a conexão: o AsyncLocalStorage acompanha a cadeia de promises, então
 * `AtorDaRequisicao.atual()` é sempre o da requisição que pediu, mesmo com várias em paralelo.
 */
async function obterConexao(): Promise<oracledb.Connection> {
  const login = loginDoUsuario(AtorDaRequisicao.atual()?.email);
  const pool = await obterPool();
  const conexao = await pool.getConnection();
  conexao.clientId = login;
  return conexao;
}

async function fechar(conexao: oracledb.Connection): Promise<void> {
  try {
    await conexao.close();
  } catch {
    // a conexão já estava perdida; o pool descarta
  }
}

/**
 * Executa `fn` numa transação: commit se terminar, rollback se lançar. Quem grava e precisa de
 * consistência (movimentação com trava de linha, importação de NF-e) usa isto.
 */
export async function comTransacao<T>(fn: (sessao: Sessao) => Promise<T>): Promise<T> {
  const conexao = await obterConexao();
  try {
    const resultado = await fn(criarSessao(conexao, false));
    await conexao.commit();
    return resultado;
  } catch (erro) {
    try {
      await conexao.rollback();
    } catch {
      // se o rollback falhar, a conexão é descartada ao fechar; o erro original é o que importa
    }
    throw erro;
  } finally {
    await fechar(conexao);
  }
}

/** Uma consulta avulsa (leitura), numa conexão emprestada só para ela. */
export async function consultar<T = Record<string, unknown>>(sql: string, binds: Binds = {}): Promise<T[]> {
  const conexao = await obterConexao();
  try {
    return await criarSessao(conexao, false).consultar<T>(sql, binds);
  } finally {
    await fechar(conexao);
  }
}

/** Um comando avulso, com commit imediato. Para várias gravações juntas use `comTransacao`. */
export async function executar(sql: string, binds: Binds = {}): Promise<ResultadoExecucao> {
  const conexao = await obterConexao();
  try {
    return await criarSessao(conexao, true).executar(sql, binds);
  } finally {
    await fechar(conexao);
  }
}
