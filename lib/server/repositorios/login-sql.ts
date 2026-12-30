/**
 * Pedaços de SQL para o login que as colunas de auditoria guardam (ADR 0017): a parte do e-mail
 * antes do `@`, em minúsculas, cortada em 30 caracteres (a mesma regra de `loginDoUsuario`).
 */

/** O login do usuário cujo e-mail está na coluna ou expressão dada. */
export const loginDoEmailSql = (email: string): string =>
  `SUBSTR(LOWER(SUBSTR(${email}, 1, INSTR(${email}, '@') - 1)), 1, 30)`;

/**
 * O nome do usuário cujo login está na coluna dada, ou o próprio login quando nenhum usuário o
 * tem (pessoa que só existe no histórico). `alias` é um apelido livre para a tabela de usuários
 * dentro da subconsulta.
 */
export const nomeDoLoginSql = (login: string, alias = "ULG"): string =>
  `NVL((SELECT ${alias}.NOME FROM LAB_EST_USUARIO ${alias}
         WHERE ${alias}.EMAIL IS NOT NULL
           AND ${loginDoEmailSql(`${alias}.EMAIL`)} = ${login}
           AND ROWNUM = 1), ${login})`;
