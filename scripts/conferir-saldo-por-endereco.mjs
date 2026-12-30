#!/usr/bin/env node
/**
 * Confere (SOMENTE LEITURA) a invariante do saldo por endereço: para todo item, a soma das linhas de
 * LAB_EST_ITEM_ENDERECO é a QUANTIDADE e o VOLUME dele. Lista o que não bate e sai com código 1; nunca corrige
 * nada. É a conferência depois de aplicar o DDL da etapa 2 do endereçamento e o detector de uso do app NestJS
 * antigo, que não conhece os endereços: lançar movimentação ou editar quantidade por ele quebra a soma.
 *
 *   npm run banco:conferir-saldo        (ou: node scripts/conferir-saldo-por-endereco.mjs)
 *
 * Usa as mesmas variáveis da aplicação (DB_ORACLE_*, DB_ORACLE_SCHEMA, DB_ORACLE_CLIENT_LIB). Confere:
 *   1. soma dos endereços diferente da quantidade ou do volume do item;
 *   2. item com saldo e sem linha de endereço;
 *   3. saldo em local inativo;
 *   4. texto de exibição do local no item (LAB_EST_ITEM.LOCALIZACAO) diferente do(s) caminho(s) do(s) endereço(s):
 *      com um endereço só, é o caminho (o Sem endereço fica sem texto); com vários (etapa 3), lista todos os
 *      caminhos separados por "; " (se o texto não foi cortado em 120 caracteres, cada caminho precisa estar nele);
 *   5. item com texto de local mas sem linha de endereço (o texto não aponta para nada).
 * Saída: só ids e códigos de item e nomes de local; nenhuma senha nem valor de configuração.
 */
import oracledb from "oracledb";

/** Tamanho da coluna do texto de exibição e o prefixo de corte (o banco é Latin1: 3 pontos, não "…"). */
const TEXTO_MAX = 120;
const PREFIXO_DE_CORTE = "... > ";

/** As conferências, com o schema já validado. Cada uma devolve linhas só quando há divergência. */
export function conferencias(schema) {
  if (!/^[A-Za-z][A-Za-z0-9_$#]*$/.test(schema)) throw new Error("DB_ORACLE_SCHEMA inválido.");
  const S = schema.toUpperCase();
  return [
    {
      titulo: "Soma dos endereços diferente da quantidade ou do volume do item",
      sql: `SELECT i.ITEM_ID, i.CODIGO, i.QUANTIDADE, NVL(SUM(e.QUANTIDADE), 0) AS SOMA_QTD, i.VOLUME, NVL(SUM(e.VOLUME), 0) AS SOMA_VOL
              FROM ${S}.LAB_EST_ITEM i LEFT JOIN ${S}.LAB_EST_ITEM_ENDERECO e ON e.ITEM_ID = i.ITEM_ID
             GROUP BY i.ITEM_ID, i.CODIGO, i.QUANTIDADE, i.VOLUME
            HAVING i.QUANTIDADE <> NVL(SUM(e.QUANTIDADE), 0) OR i.VOLUME <> NVL(SUM(e.VOLUME), 0)`,
    },
    {
      titulo: "Item com saldo e sem linha de endereço",
      sql: `SELECT i.ITEM_ID, i.CODIGO FROM ${S}.LAB_EST_ITEM i
             WHERE (i.QUANTIDADE > 0 OR i.VOLUME > 0)
               AND NOT EXISTS (SELECT 1 FROM ${S}.LAB_EST_ITEM_ENDERECO e WHERE e.ITEM_ID = i.ITEM_ID)`,
    },
    {
      titulo: "Saldo em local inativo",
      sql: `SELECT e.ITEM_ID, l.LOCALIZACAO_ID, l.NOME
              FROM ${S}.LAB_EST_ITEM_ENDERECO e JOIN ${S}.LAB_EST_LOCALIZACAO l ON l.LOCALIZACAO_ID = e.LOCALIZACAO_ID
             WHERE l.ATIVO = 0 AND (e.QUANTIDADE > 0 OR e.VOLUME > 0)`,
    },
    {
      titulo: "Texto de exibição do local diferente do(s) caminho(s) do(s) endereço(s) (o Sem endereço sozinho fica sem texto)",
      // Linhas que contam para o texto: as com saldo; sem nenhuma com saldo, a linha única em zero (o item "mora" ali).
      // WITH recursivo: SYS_CONNECT_BY_PATH dá ORA-30004 se um nome contiver o separador ' > '.
      sql: `WITH CAM (LOCALIZACAO_ID, CAMINHO) AS (
              SELECT LOCALIZACAO_ID, CAST(NOME AS VARCHAR2(4000)) FROM ${S}.LAB_EST_LOCALIZACAO WHERE LOCALIZACAO_PAI_ID IS NULL
              UNION ALL
              SELECT f.LOCALIZACAO_ID, a.CAMINHO || ' > ' || f.NOME FROM ${S}.LAB_EST_LOCALIZACAO f JOIN CAM a ON f.LOCALIZACAO_PAI_ID = a.LOCALIZACAO_ID),
            COM_SALDO AS (
              SELECT ITEM_ID, COUNT(*) AS N FROM ${S}.LAB_EST_ITEM_ENDERECO WHERE QUANTIDADE > 0 OR VOLUME > 0 GROUP BY ITEM_ID),
            R AS (
              SELECT e.ITEM_ID, e.LOCALIZACAO_ID, COUNT(*) OVER (PARTITION BY e.ITEM_ID) AS NLINHAS
                FROM ${S}.LAB_EST_ITEM_ENDERECO e LEFT JOIN COM_SALDO s ON s.ITEM_ID = e.ITEM_ID
               WHERE NVL(s.N, 0) = 0 OR e.QUANTIDADE > 0 OR e.VOLUME > 0)
            SELECT i.ITEM_ID, i.CODIGO, i.LOCALIZACAO AS TEXTO, c.CAMINHO
              FROM ${S}.LAB_EST_ITEM i
              JOIN R ON R.ITEM_ID = i.ITEM_ID
              JOIN ${S}.LAB_EST_LOCALIZACAO l ON l.LOCALIZACAO_ID = R.LOCALIZACAO_ID
              JOIN CAM c ON c.LOCALIZACAO_ID = R.LOCALIZACAO_ID
             WHERE (R.NLINHAS = 1 AND l.CODIGO = 'SEM-END' AND i.LOCALIZACAO IS NOT NULL)
                OR (R.NLINHAS = 1 AND l.CODIGO <> 'SEM-END' AND NVL(i.LOCALIZACAO, '~') <>
                     CASE WHEN LENGTH(c.CAMINHO) > ${TEXTO_MAX} THEN '${PREFIXO_DE_CORTE}' || SUBSTR(c.CAMINHO, -${TEXTO_MAX - PREFIXO_DE_CORTE.length}) ELSE c.CAMINHO END)
                OR (R.NLINHAS > 1 AND l.CODIGO <> 'SEM-END'
                    AND (i.LOCALIZACAO IS NULL OR (LENGTH(i.LOCALIZACAO) < ${TEXTO_MAX - 3} AND INSTR(i.LOCALIZACAO, c.CAMINHO) = 0)))`,
    },
    {
      titulo: "Item com texto de local mas sem linha de endereço",
      sql: `SELECT i.ITEM_ID, i.CODIGO, i.LOCALIZACAO AS TEXTO FROM ${S}.LAB_EST_ITEM i
             WHERE i.LOCALIZACAO IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM ${S}.LAB_EST_ITEM_ENDERECO e WHERE e.ITEM_ID = i.ITEM_ID)`,
    },
  ];
}

/** Roda todas na conexão dada (a transação em curso, se houver) e devolve só as que têm divergência. */
export async function conferir(conexao, schema) {
  const achados = [];
  for (const c of conferencias(schema)) {
    const r = await conexao.execute(c.sql, [], { outFormat: oracledb.OUT_FORMAT_OBJECT });
    if (r.rows.length) achados.push({ titulo: c.titulo, linhas: r.rows });
  }
  return achados;
}

async function principal() {
  const exigir = (nome) => {
    const v = process.env[nome]?.trim();
    if (!v) {
      console.error(`Falta a variável ${nome}.`);
      process.exit(2);
    }
    return v;
  };
  const schema = exigir("DB_ORACLE_SCHEMA");
  const libDir = process.env.DB_ORACLE_CLIENT_LIB?.trim();
  if (libDir) oracledb.initOracleClient({ libDir });
  else oracledb.initOracleClient();
  const conexao = await oracledb.getConnection({
    user: exigir("DB_ORACLE_USER"),
    password: exigir("DB_ORACLE_PASSWORD"),
    connectString: `${exigir("DB_ORACLE_HOST")}:${process.env.DB_ORACLE_PORT?.trim() || "1521"}/${exigir("DB_ORACLE_SERVICE")}`,
  });
  try {
    const achados = await conferir(conexao, schema);
    if (achados.length === 0) {
      console.log("Saldo por endereço conferido: a soma dos endereços bate com a quantidade e o volume de todos os itens.");
      return;
    }
    console.log(`O saldo por endereço NÃO confere (${achados.length} tipo(s) de divergência):`);
    for (const a of achados) {
      console.log(`\n- ${a.titulo} (${a.linhas.length}):`);
      for (const linha of a.linhas.slice(0, 20)) console.log("   ", Object.values(linha).join(" | "));
      if (a.linhas.length > 20) console.log(`    ... e mais ${a.linhas.length - 20}`);
    }
    console.log("\nCausa mais provável: alguém lançou movimentação ou editou a quantidade de um item pelo sistema antigo (NestJS), que não conhece os endereços.");
    process.exitCode = 1;
  } finally {
    await conexao.close();
  }
}

// Só roda quando chamado como programa (importado por um teste, não conecta).
if (process.argv[1]?.endsWith("conferir-saldo-por-endereco.mjs")) {
  principal().catch((erro) => {
    console.error(`Falha ao conferir: ${erro instanceof Error ? erro.message : String(erro)}`);
    process.exit(2);
  });
}
