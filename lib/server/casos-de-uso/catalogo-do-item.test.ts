import { describe, expect, it } from "vitest";
import type { UsoDeCategoria } from "@/lib/server/dominio/ficha";
import { ErroHttp } from "@/lib/server/erros/http";
import { type PerguntasDoCatalogo, catalogoParaAlteracao, catalogoParaCriacao } from "./catalogo-do-item";

class Perguntas implements PerguntasDoCatalogo {
  slugs = new Map<string, number>(); // slug -> id do item que o tem
  usos = new Map<number, UsoDeCategoria>([[1, "AMBOS"], [2, "ITEM"], [3, "EQUIPAMENTO"]]);
  slugsDosItens = new Map<number, string | null>();
  async slugExiste(slug: string, ignorarId?: number) {
    const dono = this.slugs.get(slug.toLowerCase());
    return dono !== undefined && dono !== ignorarId;
  }
  async slugDoItem(itemId: number) {
    return this.slugsDosItens.get(itemId) ?? null;
  }
  async usoDaCategoria(id: number) {
    return this.usos.get(id) ?? null;
  }
}

const ficha = {
  noCatalogo: true,
  anoLancamento: 2023,
  descricaoCurta: "Descrição curta do equipamento.",
  descricaoCompleta: "Descrição completa do equipamento de teste.",
};
const contexto = { descricao: "Máquina de Corte", categoriaId: 1, perfil: "EDITOR" as const, fabricante: "Acme", modelo: "M1" };

async function erroDe(promessa: Promise<unknown>): Promise<ErroHttp> {
  try {
    await promessa;
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroHttp);
    return erro as ErroHttp;
  }
  throw new Error("deveria falhar");
}

describe("catalogoParaCriacao", () => {
  it("sem a flag, não mexe em nada; com campo da ficha e sem flag, é 400", async () => {
    const p = new Perguntas();
    expect(await catalogoParaCriacao(p, {}, contexto)).toEqual({});
    expect(await catalogoParaCriacao(p, { noCatalogo: false }, contexto)).toEqual({});
    const erro = await erroDe(catalogoParaCriacao(p, { destaque: true }, contexto));
    expect(erro.corpo).toMatchObject({ error: "CATALOGO_SEM_FLAG" });
  });

  it("gera o slug da descrição, com sufixo quando existe, e aplica os padrões", async () => {
    const p = new Perguntas();
    p.slugs.set("maquina-de-corte", 99);
    const colunas = await catalogoParaCriacao(p, ficha, contexto);
    expect(colunas).toMatchObject({ noCatalogo: true, slug: "maquina-de-corte-2", catalogoAtivo: true, destaque: false, ordemDestaque: 0, anoLancamento: 2023 });
  });

  it("exige a ficha completa (400 com o mapa de campos)", async () => {
    const erro = await erroDe(catalogoParaCriacao(new Perguntas(), { noCatalogo: true }, { ...contexto, fabricante: null }));
    expect(erro.status).toBe(400);
    expect(erro.corpo).toMatchObject({ error: "CATALOGO_CAMPOS_OBRIGATORIOS" });
    expect(Object.keys((erro.corpo as { campos: object }).campos)).toEqual(expect.arrayContaining(["fabricante", "anoLancamento", "descricaoCurta", "descricaoCompleta"]));
  });

  it("recusa categoria só de itens (422) e categoria inexistente (422)", async () => {
    const p = new Perguntas();
    expect((await erroDe(catalogoParaCriacao(p, ficha, { ...contexto, categoriaId: 2 }))).corpo).toMatchObject({ error: "CATEGORIA_NAO_PERMITE_EQUIPAMENTO" });
    expect((await erroDe(catalogoParaCriacao(p, ficha, { ...contexto, categoriaId: 9 }))).corpo).toMatchObject({ error: "CATEGORIA_INEXISTENTE" });
    await expect(catalogoParaCriacao(p, ficha, { ...contexto, categoriaId: 3 })).resolves.toBeTruthy();
  });

  it("slug explícito: só admin (403), bem formado (400) e livre (409)", async () => {
    const p = new Perguntas();
    expect((await erroDe(catalogoParaCriacao(p, { ...ficha, slug: "meu-slug" }, contexto))).corpo).toMatchObject({ error: "SLUG_SO_ADMIN" });
    const admin = { ...contexto, perfil: "ADMIN" as const };
    expect((await erroDe(catalogoParaCriacao(p, { ...ficha, slug: "Maiúscula" }, admin))).status).toBe(400);
    p.slugs.set("meu-slug", 5);
    expect((await erroDe(catalogoParaCriacao(p, { ...ficha, slug: "meu-slug" }, admin))).corpo).toMatchObject({ error: "SLUG_DUPLICADO" });
    expect((await catalogoParaCriacao(p, { ...ficha, slug: "outro-slug" }, admin)).slug).toBe("outro-slug");
  });
});

describe("catalogoParaAlteracao", () => {
  const atualFora = { id: 7, noCatalogo: false, categoriaId: 1, ficha: null };
  const final = { descricao: "Máquina de Corte", fabricante: "Acme", modelo: "M1", mudou: false };

  it("fora do catálogo, só a flag muda: ficha nova é 400; desmarcar guarda a ficha", async () => {
    const p = new Perguntas();
    expect(await catalogoParaAlteracao(p, {}, atualFora, 1, final, "EDITOR")).toEqual({});
    expect((await erroDe(catalogoParaAlteracao(p, { destaque: true }, atualFora, 1, final, "EDITOR"))).corpo).toMatchObject({ error: "CATALOGO_SEM_FLAG" });
    const noCat = { ...atualFora, noCatalogo: true };
    expect(await catalogoParaAlteracao(p, { noCatalogo: false }, noCat, 1, final, "EDITOR")).toEqual({ noCatalogo: false });
  });

  it("entrando no catálogo confere a ficha, a categoria e gera o slug na primeira vez", async () => {
    const p = new Perguntas();
    const colunas = await catalogoParaAlteracao(p, ficha, atualFora, 1, final, "EDITOR");
    expect(colunas).toMatchObject({ noCatalogo: true, slug: "maquina-de-corte", anoLancamento: 2023 });
    expect((await erroDe(catalogoParaAlteracao(p, ficha, atualFora, 2, final, "EDITOR"))).corpo).toMatchObject({ error: "CATEGORIA_NAO_PERMITE_EQUIPAMENTO" });
  });

  it("voltando ao catálogo com a ficha guardada e o slug antigo, o slug não muda", async () => {
    const p = new Perguntas();
    p.slugsDosItens.set(7, "slug-antigo");
    const guardado = { id: 7, noCatalogo: false, categoriaId: 1, ficha: { descricaoCurta: "Descrição curta guardada.", descricaoCompleta: "Descrição completa guardada com folga.", anoLancamento: 2021 } };
    const colunas = await catalogoParaAlteracao(p, { noCatalogo: true }, guardado, 1, final, "EDITOR");
    expect(colunas).toEqual({ noCatalogo: true });
  });

  it("no catálogo, uma edição só de estoque não reconfere a ficha; mexer na ficha ou em fabricante reconfere", async () => {
    const p = new Perguntas();
    p.slugsDosItens.set(7, "slug-atual");
    const dentro = { id: 7, noCatalogo: true, categoriaId: 1, ficha: null }; // ficha incompleta de propósito
    expect(await catalogoParaAlteracao(p, {}, dentro, 1, final, "EDITOR")).toEqual({});
    expect((await erroDe(catalogoParaAlteracao(p, { destaque: true }, dentro, 1, final, "EDITOR"))).status).toBe(400);
    expect((await erroDe(catalogoParaAlteracao(p, {}, dentro, 1, { ...final, fabricante: null, mudou: true }, "EDITOR"))).status).toBe(400);
  });

  it("trocar o slug: só admin, livre, e repetir o slug que já tem não conta como troca", async () => {
    const p = new Perguntas();
    p.slugsDosItens.set(7, "slug-atual");
    p.slugs.set("slug-atual", 7);
    p.slugs.set("de-outro", 8);
    const completo = { id: 7, noCatalogo: true, categoriaId: 1, ficha: { descricaoCurta: "Descrição curta guardada.", descricaoCompleta: "Descrição completa guardada com folga.", anoLancamento: 2021 } };
    expect((await erroDe(catalogoParaAlteracao(p, { slug: "novo" }, completo, 1, final, "EDITOR"))).status).toBe(403);
    expect(await catalogoParaAlteracao(p, { slug: "slug-atual" }, completo, 1, final, "EDITOR")).toEqual({});
    expect((await erroDe(catalogoParaAlteracao(p, { slug: "de-outro" }, completo, 1, final, "ADMIN"))).corpo).toMatchObject({ error: "SLUG_DUPLICADO" });
    expect(await catalogoParaAlteracao(p, { slug: "novo" }, completo, 1, final, "ADMIN")).toEqual({ slug: "novo" });
  });

  it("valida o ano mesmo sem reconferir o resto", async () => {
    const p = new Perguntas();
    p.slugsDosItens.set(7, "s");
    const dentro = { id: 7, noCatalogo: true, categoriaId: 1, ficha: { descricaoCurta: "Descrição curta guardada.", descricaoCompleta: "Descrição completa guardada com folga.", anoLancamento: 2021 } };
    expect((await erroDe(catalogoParaAlteracao(p, { anoLancamento: 1800 }, dentro, 1, final, "EDITOR"))).status).toBe(400);
  });
});
