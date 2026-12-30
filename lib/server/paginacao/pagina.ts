import { z } from "zod";
import { requisicaoInvalida } from "@/lib/server/erros/http";

/**
 * lib/server/paginacao/pagina.ts
 * Paginação e ordenação das listas (porte de `common/pagination` da develop). O formato do
 * `meta` é o que o componente Pagination do design system consome, sem adaptador na tela.
 */

export interface PageRequest {
  page: number;
  pageSize: number;
}

export interface PageMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface Page<T> {
  items: T[];
  meta: PageMeta;
}

export function montarPagina<T>(items: T[], totalItems: number, pedido: PageRequest): Page<T> {
  return {
    items,
    meta: {
      page: pedido.page,
      pageSize: pedido.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / pedido.pageSize),
    },
  };
}

export const DIRECOES = ["asc", "desc"] as const;
export type Direcao = (typeof DIRECOES)[number];

/** `page` começa em 1 (padrão 1); `pageSize` de 1 a 100 (padrão 20). */
export const esquemaDePagina = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Sentido da ordenação (padrão: crescente). */
export const esquemaDeDirecao = z.object({ direcao: z.enum(DIRECOES).optional() });

/**
 * Lê `page`, `pageSize` e `direcao` da query string. Valor inválido dá 400 com a lista das
 * mensagens, como o ValidationPipe da develop.
 */
export function lerPaginacao(params: URLSearchParams): PageRequest & { direcao?: Direcao } {
  const bruto = {
    page: params.get("page") ?? undefined,
    pageSize: params.get("pageSize") ?? undefined,
    direcao: params.get("direcao") ?? undefined,
  };
  const resultado = esquemaDePagina.merge(esquemaDeDirecao).safeParse(bruto);
  if (!resultado.success) {
    throw requisicaoInvalida({
      error: "Bad Request",
      message: resultado.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`),
    });
  }
  return resultado.data;
}

export const sentidoSql = (direcao?: Direcao): "ASC" | "DESC" => (direcao === "desc" ? "DESC" : "ASC");

/**
 * Cláusula ORDER BY de uma coluna da LISTA BRANCA do repositório: o cliente só manda a chave
 * (`codigo`, `descricao`...), nunca SQL. Valores vazios ficam sempre por último.
 */
export function ordemSql<Chave extends string>(
  colunas: Readonly<Record<Chave, string>>,
  chave: Chave,
  direcao?: Direcao,
  desempate?: string,
): string {
  const coluna = colunas[chave];
  if (!coluna) throw new RangeError(`Coluna de ordenação fora da lista: ${String(chave)}`);
  const partes = [`${coluna} ${sentidoSql(direcao)} NULLS LAST`];
  if (desempate) partes.push(desempate);
  return partes.join(", ");
}

/** `OFFSET ... ROWS FETCH NEXT ... ROWS ONLY` com binds nomeados (sem palavras reservadas). */
export function limitesSql(pedido: PageRequest): { sql: string; binds: Record<string, number> } {
  return {
    sql: "OFFSET :pgInicio ROWS FETCH NEXT :pgTamanho ROWS ONLY",
    binds: { pgInicio: (pedido.page - 1) * pedido.pageSize, pgTamanho: pedido.pageSize },
  };
}
