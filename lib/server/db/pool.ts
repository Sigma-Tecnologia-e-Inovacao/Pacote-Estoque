import "server-only";

import oracledb from "oracledb";
import { obterConfig } from "@/lib/server/config";

/**
 * lib/server/db/pool.ts
 * Pool único do oracledb. Guardado em `globalThis` para sobreviver ao hot reload do
 * Next em desenvolvimento (sem isso cada recarga abriria um pool novo).
 *
 * Cada sessão nova do pool recebe, em `sessionCallback`:
 *  - fuso UTC (colunas TIMESTAMP WITH LOCAL TIME ZONE voltam sempre em UTC);
 *  - CURRENT_SCHEMA = DB_ORACLE_SCHEMA: o usuário de aplicação não é o dono dos objetos,
 *    então nenhum SQL leva o nome do schema escrito.
 * O modo thick (Instant Client) liga quando DB_ORACLE_CLIENT_LIB existe; o servidor
 * `oradsv` exige criptografia nativa de rede (ORA-12660 em modo thin).
 */

interface EstadoGlobal {
  pool?: Promise<oracledb.Pool>;
  clienteIniciado?: boolean;
}

const global_ = globalThis as typeof globalThis & { __oraclePool?: EstadoGlobal };
const estado: EstadoGlobal = (global_.__oraclePool ??= {});

/** CLOB volta como texto (e não como objeto Lob): o catálogo guarda descrições longas em CLOB. */
oracledb.fetchAsString = [oracledb.CLOB];

function iniciarClienteThick(pasta: string | undefined): void {
  if (!pasta || estado.clienteIniciado) return;
  oracledb.initOracleClient({ libDir: pasta });
  estado.clienteIniciado = true;
}

/** Teto do pool (DB_ORACLE_POOL_MAX, até 10); UV_THREADPOOL_SIZE precisa ser maior que ele. */
const POOL_MAX_TETO = 10;

async function criarPool(): Promise<oracledb.Pool> {
  const { db } = obterConfig();
  // O driver lê estas duas ao abrir sessão. Deslocamento numérico, não o nome 'UTC':
  // com nome de região o cliente thick pede arquivo de fuso e dá ORA-01805 em Oracle 19c.
  process.env.ORA_SDTZ = "+00:00";
  // Colunas de auditoria são DATE preenchidas com SYSDATE do servidor do banco; o driver
  // converte DATE com o fuso DESTE processo, que deve ser o do servidor do banco.
  process.env.TZ ||= "America/Sao_Paulo";
  iniciarClienteThick(db.clientLib);
  // Cada chamada ao Oracle ocupa uma thread do libuv (padrão 4). Transações esperando a trava de linha do
  // mesmo item ocupariam todas e a que grava ficaria sem thread: trava total. Vale só se ainda não foi
  // usado o pool de threads (o Node o lê ao subir, então aqui costuma ser tarde demais). Quem garante o valor é
  // a imagem (Dockerfile) e, rodando local, `npm run dev` e `npm start` (scripts/next-com-threads.mjs).
  process.env.UV_THREADPOOL_SIZE ||= String(POOL_MAX_TETO + 6);

  return oracledb.createPool({
    user: db.user,
    password: db.password,
    connectString: `${db.host}:${db.port}/${db.service}`,
    poolMin: 1,
    poolMax: db.poolMax,
    poolIncrement: 1,
    // Fila de espera por conexão: melhor falhar logo (503) do que pendurar a requisição.
    queueTimeout: 15_000,
    // Sessão nova: UTC e schema. (O driver quer o estilo callback: função async não responde.)
    sessionCallback: (
      conexao: oracledb.Connection,
      _etiqueta: string,
      pronto: (erro?: Error) => void,
    ) => {
      conexao
        .execute("ALTER SESSION SET TIME_ZONE = '+00:00'")
        // O nome do schema foi validado por regex em lib/server/config.ts.
        .then(() => conexao.execute(`ALTER SESSION SET CURRENT_SCHEMA = ${db.schema}`))
        .then(() => pronto(), pronto);
    },
  });
}

/** Pool do processo, criado na primeira chamada. Falha na criação não fica guardada. */
export function obterPool(): Promise<oracledb.Pool> {
  if (!estado.pool) {
    estado.pool = criarPool().catch((erro: unknown) => {
      estado.pool = undefined;
      throw erro;
    });
  }
  return estado.pool;
}

/** Verifica o banco com `SELECT 1 FROM DUAL` (usado pela rota de prontidão). */
export async function verificarBanco(): Promise<void> {
  const pool = await obterPool();
  const conexao = await pool.getConnection();
  try {
    await conexao.execute("SELECT 1 FROM DUAL");
  } finally {
    await conexao.close();
  }
}
