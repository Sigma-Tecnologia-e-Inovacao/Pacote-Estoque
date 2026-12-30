import oracledb from "oracledb";
import { sanitizarParaLatin1 } from "./latin1";

/**
 * SQL cru (Oracle) com binds NOMEADOS (`:itemId`), identificadores em maiúsculas sem aspas
 * (`LAB_EST_ITEM`) e os valores num objeto. Nunca se concatena valor no SQL.
 *
 * Este módulo só adapta o que o driver não faz sozinho (porte de `consulta.ts` da develop):
 *  - toda string ligada é ajustada para ISO-8859-1, o charset do banco (ver latin1.ts);
 *  - booleano vira 1/0 e `undefined` vira NULL;
 *  - as linhas voltam com chaves em minúsculas (o Oracle põe os aliases sem aspas em maiúsculas),
 *    então `SELECT ITEM_ID` é lido como `linha.item_id`.
 *
 * Data (`Date`) vai como TIMESTAMP WITH TIME ZONE, com o INSTANTE exato. Sem isso o modo thick envia
 * a hora de parede do fuso do PROCESSO (America/Sao_Paulo, necessário para ler as colunas DATE da
 * auditoria) e o banco a lê no fuso da sessão (UTC): um filtro de período erraria por 3 horas.
 *
 * Booleano no Oracle é NUMBER(1): volta como 0/1, e `''` volta como NULL.
 *
 * Nomes de bind a evitar: palavras reservadas do Oracle (`:desc`, `:order`, `:size`, `:date`...)
 * dão ORA-01745. Use nomes descritivos (`:descricao`, `:ordemItem`).
 */

export type Binds = Record<string, unknown>;

function valorOracle(valor: unknown): unknown {
  if (valor === undefined) return null;
  if (typeof valor === "boolean") return valor ? 1 : 0;
  if (typeof valor === "string") return sanitizarParaLatin1(valor);
  if (valor instanceof Date) return { val: valor, type: oracledb.DB_TYPE_TIMESTAMP_TZ };
  return valor;
}

/**
 * Texto para uma coluna CLOB (observação, descrição completa): vai como CLOB de verdade, porque o
 * bind comum de string não passa de 32 KB, e já sanitizado para Latin-1 (o bind em objeto não passa
 * por `prepararBinds`).
 */
export const clob = (texto: string | null | undefined): unknown =>
  texto === null || texto === undefined
    ? null
    : { val: sanitizarParaLatin1(texto), type: oracledb.DB_TYPE_CLOB, dir: oracledb.BIND_IN };

/** Os binds de um comando, prontos para o driver. */
export function prepararBinds(binds: Binds = {}): Binds {
  const saida: Binds = {};
  for (const [nome, valor] of Object.entries(binds)) {
    saida[nome] = valorOracle(valor);
  }
  return saida;
}

/** Limite do Oracle para os elementos de uma lista `IN (...)`. */
export const MAX_EM_LISTA = 1000;

/**
 * `IN (:ids0, :ids1, ...)` para uma lista: devolve os marcadores e os binds a juntar aos do
 * comando. Lista vazia não casa com nada (`NULL`).
 */
export function emLista(prefixo: string, valores: readonly unknown[]): { sql: string; binds: Binds } {
  if (valores.length === 0) return { sql: "NULL", binds: {} };
  if (valores.length > MAX_EM_LISTA) {
    throw new RangeError(`Lista com mais de ${MAX_EM_LISTA} elementos não cabe em IN (...).`);
  }
  const binds: Binds = {};
  const nomes = valores.map((valor, i) => {
    binds[`${prefixo}${i}`] = valor;
    return `:${prefixo}${i}`;
  });
  return { sql: nomes.join(", "), binds };
}

/** Linhas com as chaves em minúsculas. */
export function linhasEmMinusculas<T>(linhas: readonly Record<string, unknown>[] | undefined): T[] {
  return (linhas ?? []).map((linha) => {
    const nova: Record<string, unknown> = {};
    for (const [chave, valor] of Object.entries(linha)) nova[chave.toLowerCase()] = valor;
    return nova as T;
  });
}
