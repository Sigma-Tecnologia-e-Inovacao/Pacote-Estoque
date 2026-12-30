import { consultar, type Sessao } from "@/lib/server/db/transacao";
import { SEM_USO, type Usos } from "@/lib/server/dominio/usos";
import { loginDoEmailSql } from "./login-sql";

/**
 * Contadores de uso dos cadastros (porte de `usos.queries.ts` da develop). Categoria e projeto se
 * ligam por id (chave estrangeira); localização, unidade, fabricante e usuário ficam como TEXTO em
 * itens e movimentações, então casam por nome, sem diferenciar maiúsculas nem espaços das pontas.
 */

/** Chave de um contador: um id (categoria, projeto) ou um nome em minúsculas. */
export type ChaveDeUso = string | number;

/** Só o que estes contadores precisam de uma sessão: ler. */
type Leitor = Pick<Sessao, "consultar">;

const avulso: Leitor = { consultar };

type Linha = { chave: ChaveDeUso | null; n: number };

/** chave -> contagem, de uma consulta `SELECT chave, n`. */
async function contar(leitor: Leitor, sql: string): Promise<Map<ChaveDeUso, number>> {
  const linhas = await leitor.consultar<Linha>(sql);
  return new Map(linhas.filter((l) => l.chave !== null).map((l) => [l.chave as ChaveDeUso, l.n]));
}

function combinar(
  itens: Map<ChaveDeUso, number>,
  movimentacoes: Map<ChaveDeUso, number>,
): Map<ChaveDeUso, Usos> {
  const chaves = new Set([...itens.keys(), ...movimentacoes.keys()]);
  return new Map(
    [...chaves].map((chave) => [chave, { itens: itens.get(chave) ?? 0, movimentacoes: movimentacoes.get(chave) ?? 0 }]),
  );
}

/**
 * Contagem de itens pelo texto (aparado, em minúsculas) de uma coluna de LAB_EST_ITEM. O Oracle
 * não tem GROUP BY posicional e trata '' como NULL, então o valor em branco é pulado com
 * `IS NOT NULL`. `coluna` é um de três nomes fixos (nunca texto do usuário).
 */
const itensPorTexto = (coluna: "LOCALIZACAO" | "UNIDADE" | "FABRICANTE") =>
  `SELECT LOWER(TRIM(${coluna})) AS CHAVE, COUNT(*) AS N
     FROM LAB_EST_ITEM
    WHERE TRIM(${coluna}) IS NOT NULL
    GROUP BY LOWER(TRIM(${coluna}))`;

export const SQL_USOS = {
  categorias: `SELECT CATEGORIA_ID AS CHAVE, COUNT(*) AS N FROM LAB_EST_ITEM GROUP BY CATEGORIA_ID`,
  projetosItens: `SELECT PROJETO_ID AS CHAVE, COUNT(*) AS N FROM (
         SELECT ITEM_ID, PROJETO_ID FROM LAB_EST_ITEM WHERE PROJETO_ID IS NOT NULL
         UNION
         SELECT ITEM_ID, PROJETO_ID FROM LAB_EST_ITEM_PROJETO
       ) VINCULOS GROUP BY PROJETO_ID`,
  projetosMovimentacoes: `SELECT PROJETO_ID AS CHAVE, COUNT(*) AS N
         FROM LAB_EST_MOVIMENTACAO WHERE PROJETO_ID IS NOT NULL GROUP BY PROJETO_ID`,
  localizacoes: itensPorTexto("LOCALIZACAO"),
  unidades: itensPorTexto("UNIDADE"),
  fabricantes: itensPorTexto("FABRICANTE"),
  // Os itens guardam o LOGIN de quem os criou ou alterou (ADR 0017); o histórico de itens feitos
  // antes disso guarda o nome, então o nome também casa.
  usuariosItens: `SELECT LOWER(TRIM(U.NOME)) AS CHAVE, COUNT(DISTINCT I.ITEM_ID) AS N
         FROM LAB_EST_USUARIO U
         JOIN LAB_EST_ITEM I
           ON (U.EMAIL IS NOT NULL AND (I.USUARIO_INCLUSAO = ${loginDoEmailSql("U.EMAIL")}
                                     OR I.USUARIO_ALTERACAO = ${loginDoEmailSql("U.EMAIL")}))
           OR LOWER(TRIM(I.USUARIO_INCLUSAO)) = LOWER(TRIM(U.NOME))
           OR LOWER(TRIM(I.USUARIO_ALTERACAO)) = LOWER(TRIM(U.NOME))
        GROUP BY LOWER(TRIM(U.NOME))`,
  usuariosMovimentacoes: `SELECT LOWER(TRIM(USUARIO)) AS CHAVE, COUNT(*) AS N
         FROM LAB_EST_MOVIMENTACAO GROUP BY LOWER(TRIM(USUARIO))`,
} as const;

export const usosQueries = {
  /** chave: id da categoria */
  async categorias(leitor: Leitor = avulso): Promise<Map<ChaveDeUso, Usos>> {
    return combinar(await contar(leitor, SQL_USOS.categorias), new Map());
  },
  /** chave: id do projeto */
  async projetos(leitor: Leitor = avulso): Promise<Map<ChaveDeUso, Usos>> {
    return combinar(
      await contar(leitor, SQL_USOS.projetosItens),
      await contar(leitor, SQL_USOS.projetosMovimentacoes),
    );
  },
  /** chave: lower(trim(localizacao)) */
  async localizacoes(leitor: Leitor = avulso): Promise<Map<ChaveDeUso, Usos>> {
    return combinar(await contar(leitor, SQL_USOS.localizacoes), new Map());
  },
  /** chave: lower(trim(unidade)). Os itens guardam a unidade como texto. */
  async unidades(leitor: Leitor = avulso): Promise<Map<ChaveDeUso, Usos>> {
    return combinar(await contar(leitor, SQL_USOS.unidades), new Map());
  },
  /** chave: lower(trim(fabricante)). Os itens guardam o fabricante como texto. */
  async fabricantes(leitor: Leitor = avulso): Promise<Map<ChaveDeUso, Usos>> {
    return combinar(await contar(leitor, SQL_USOS.fabricantes), new Map());
  },
  /** chave: lower(trim(nome do usuário)) */
  async usuarios(leitor: Leitor = avulso): Promise<Map<ChaveDeUso, Usos>> {
    return combinar(
      await contar(leitor, SQL_USOS.usuariosItens),
      await contar(leitor, SQL_USOS.usuariosMovimentacoes),
    );
  },
};

export const usosDe = (mapa: Map<ChaveDeUso, Usos>, chave: ChaveDeUso): Usos => mapa.get(chave) ?? SEM_USO;
