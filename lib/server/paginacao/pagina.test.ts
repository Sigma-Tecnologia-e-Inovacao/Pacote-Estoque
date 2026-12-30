import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import { lerPaginacao, limitesSql, montarPagina, ordemSql, sentidoSql } from "./pagina";

describe("lerPaginacao", () => {
  it("aplica os padrões", () => {
    expect(lerPaginacao(new URLSearchParams())).toEqual({ page: 1, pageSize: 20, direcao: undefined });
  });

  it("lê os valores informados", () => {
    expect(lerPaginacao(new URLSearchParams("page=3&pageSize=50&direcao=desc"))).toEqual({
      page: 3,
      pageSize: 50,
      direcao: "desc",
    });
  });

  it.each(["page=0", "page=abc", "pageSize=101", "pageSize=0", "direcao=lado"])("recusa %s com 400", (consulta) => {
    try {
      lerPaginacao(new URLSearchParams(consulta));
      throw new Error("deveria falhar");
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroHttp);
      expect((erro as ErroHttp).status).toBe(400);
    }
  });
});

describe("montarPagina", () => {
  it("calcula o total de páginas", () => {
    expect(montarPagina(["a"], 41, { page: 2, pageSize: 20 }).meta).toEqual({
      page: 2,
      pageSize: 20,
      totalItems: 41,
      totalPages: 3,
    });
  });

  it("sem itens, zero páginas", () => {
    expect(montarPagina([], 0, { page: 1, pageSize: 20 }).meta.totalPages).toBe(0);
  });
});

describe("ordenação", () => {
  const colunas = { codigo: "LOWER(ITEM.CODIGO)", quantidade: "ITEM.QUANTIDADE" } as const;

  it("sentido padrão crescente", () => {
    expect(sentidoSql()).toBe("ASC");
    expect(sentidoSql("desc")).toBe("DESC");
  });

  it("usa só colunas da lista branca e deixa vazios por último", () => {
    expect(ordemSql(colunas, "quantidade", "desc")).toBe("ITEM.QUANTIDADE DESC NULLS LAST");
    expect(ordemSql(colunas, "codigo", undefined, "ITEM.ID ASC")).toBe("LOWER(ITEM.CODIGO) ASC NULLS LAST, ITEM.ID ASC");
  });

  it("recusa coluna fora da lista (nunca vira SQL)", () => {
    expect(() => ordemSql(colunas, "1; DROP TABLE X" as keyof typeof colunas)).toThrow(RangeError);
  });
});

describe("limitesSql", () => {
  it("calcula o deslocamento da página", () => {
    expect(limitesSql({ page: 3, pageSize: 20 }).binds).toEqual({ pgInicio: 40, pgTamanho: 20 });
  });
});
