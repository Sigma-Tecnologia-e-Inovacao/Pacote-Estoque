import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import { montarMundoDeCadastros } from "@/lib/server/testes/memoria";
import { atualizarCategoria, criarCategoria, excluirCategoria, listarCategorias } from "./categorias";

async function erroDe(promessa: Promise<unknown>): Promise<ErroHttp> {
  try {
    await promessa;
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroHttp);
    return erro as ErroHttp;
  }
  throw new Error("deveria falhar");
}

describe("categoria: nome", () => {
  it("cria, lista com busca e filtra por ativo", async () => {
    const m = montarMundoDeCadastros();
    const a = await criarCategoria(m.depsCategorias, { nome: "  Robótica " });
    await criarCategoria(m.depsCategorias, { nome: "Sensores" });
    expect(a).toMatchObject({ nome: "Robótica", ativo: true, uso: "ITEM", equipamentos: 0 });
    expect(a.criadoEm).toBeInstanceOf(Date);
    expect((await listarCategorias(m.depsCategorias, { busca: "rob" })).map((c) => c.nome)).toEqual(["Robótica"]);
    await atualizarCategoria(m.depsCategorias, a.id, { ativo: false });
    expect((await listarCategorias(m.depsCategorias, { ativo: true })).map((c) => c.nome)).toEqual(["Sensores"]);
  });

  it("recusa nome repetido sem diferenciar caixa nem espaços, ao criar e ao editar", async () => {
    const m = montarMundoDeCadastros();
    await criarCategoria(m.depsCategorias, { nome: "Alfa" });
    const b = await criarCategoria(m.depsCategorias, { nome: "Beta" });
    expect((await erroDe(criarCategoria(m.depsCategorias, { nome: "  ALFA " }))).corpo).toMatchObject({ error: "CATEGORIA_DUPLICADA" });
    expect((await erroDe(atualizarCategoria(m.depsCategorias, b.id, { nome: "alfa" }))).status).toBe(409);
  });
});

describe("categoria: slug", () => {
  it("é gerado do nome (sem acento, minúsculo, com hífens)", async () => {
    const m = montarMundoDeCadastros();
    expect((await criarCategoria(m.depsCategorias, { nome: "Automação Industrial" })).slug).toBe("automacao-industrial");
  });

  it("ganha sufixo numérico quando o slug gerado já existe", async () => {
    const m = montarMundoDeCadastros();
    await criarCategoria(m.depsCategorias, { nome: "Robótica" });
    expect((await criarCategoria(m.depsCategorias, { nome: "Robotica!" })).slug).toBe("robotica-2");
    expect((await criarCategoria(m.depsCategorias, { nome: "ROBÓTICA?" })).slug).toBe("robotica-3");
  });

  it("nome sem letra nem número usa o slug padrão 'categoria'", async () => {
    const m = montarMundoDeCadastros();
    expect((await criarCategoria(m.depsCategorias, { nome: "???" })).slug).toBe("categoria");
  });

  it("usa o slug informado e recusa um repetido com 409 CATEGORIA_SLUG_DUPLICADO", async () => {
    const m = montarMundoDeCadastros();
    expect((await criarCategoria(m.depsCategorias, { nome: "Robótica", slug: "robo" })).slug).toBe("robo");
    const erro = await erroDe(criarCategoria(m.depsCategorias, { nome: "Outra", slug: "robo" }));
    expect(erro.status).toBe(409);
    expect(erro.corpo).toMatchObject({ error: "CATEGORIA_SLUG_DUPLICADO", message: "Já existe uma categoria com este slug." });
  });

  it("recusa slug inválido com 400 (maiúscula, acento, hífen sobrando, vazio, longo demais)", async () => {
    const m = montarMundoDeCadastros();
    for (const ruim of ["Robo", "robô", "-robo", "robo-", "ro--bo", "ro bo", "", "a".repeat(141)]) {
      const erro = await erroDe(criarCategoria(m.depsCategorias, { nome: "X", slug: ruim }));
      expect(erro.status, JSON.stringify(ruim)).toBe(400);
    }
  });

  it("renomear NÃO muda o slug (links e filtros públicos dependem dele); só muda quando enviado", async () => {
    const m = montarMundoDeCadastros();
    const c = await criarCategoria(m.depsCategorias, { nome: "Robótica" });
    expect((await atualizarCategoria(m.depsCategorias, c.id, { nome: "Robótica Industrial" })).slug).toBe("robotica");
    expect((await atualizarCategoria(m.depsCategorias, c.id, { slug: "robo-ind" })).slug).toBe("robo-ind");
  });

  it("recusa trocar o slug para o de outra categoria (409), mas aceita repetir o próprio", async () => {
    const m = montarMundoDeCadastros();
    await criarCategoria(m.depsCategorias, { nome: "A", slug: "a" });
    const b = await criarCategoria(m.depsCategorias, { nome: "B", slug: "b" });
    expect((await erroDe(atualizarCategoria(m.depsCategorias, b.id, { slug: "a" }))).corpo).toMatchObject({ error: "CATEGORIA_SLUG_DUPLICADO" });
    expect((await atualizarCategoria(m.depsCategorias, b.id, { slug: "b" })).slug).toBe("b");
  });

  it("se outra requisição pega o slug entre a checagem e o INSERT, tenta de novo com outro", async () => {
    const m = montarMundoDeCadastros();
    m.categorias.slugsRoubadosNaCorrida.push("robotica");
    const c = await criarCategoria(m.depsCategorias, { nome: "Robótica" });
    expect(c.slug).toBe("robotica-2");
  });
});

describe("categoria: uso", () => {
  it("o padrão é ITEM (Estoque) e o filtro ?uso traz o que serve ao uso pedido", async () => {
    const m = montarMundoDeCadastros();
    await criarCategoria(m.depsCategorias, { nome: "Só item", uso: "ITEM" });
    await criarCategoria(m.depsCategorias, { nome: "Só equip", uso: "EQUIPAMENTO" });
    await criarCategoria(m.depsCategorias, { nome: "Ambos", uso: "AMBOS" });
    await criarCategoria(m.depsCategorias, { nome: "Sem uso informado" });
    const nomes = async (uso: "ITEM" | "EQUIPAMENTO" | "AMBOS") => (await listarCategorias(m.depsCategorias, { uso })).map((c) => c.nome).sort();
    expect(await nomes("ITEM")).toEqual(["Ambos", "Sem uso informado", "Só item"]);
    expect(await nomes("EQUIPAMENTO")).toEqual(["Ambos", "Só equip"]);
    expect(await nomes("AMBOS")).toEqual(["Ambos"]);
    expect(await listarCategorias(m.depsCategorias, {})).toHaveLength(4);
  });

  it("não vira 'só itens' havendo equipamento do catálogo nela (409 USO_EM_CONFLITO)", async () => {
    const m = montarMundoDeCadastros();
    const c = await criarCategoria(m.depsCategorias, { nome: "Robótica", uso: "AMBOS" });
    m.categorias.usos.set(c.id, { itens: 5, equipamentos: 2 });
    const erro = await erroDe(atualizarCategoria(m.depsCategorias, c.id, { uso: "ITEM" }));
    expect(erro.corpo).toMatchObject({ error: "USO_EM_CONFLITO", equipamentos: 2 });
  });

  it("não vira 'só equipamentos' havendo item de estoque que não é equipamento (409 USO_EM_CONFLITO)", async () => {
    const m = montarMundoDeCadastros();
    const c = await criarCategoria(m.depsCategorias, { nome: "Robótica", uso: "AMBOS" });
    m.categorias.usos.set(c.id, { itens: 5, equipamentos: 2 });
    const erro = await erroDe(atualizarCategoria(m.depsCategorias, c.id, { uso: "EQUIPAMENTO" }));
    expect(erro.corpo).toMatchObject({ error: "USO_EM_CONFLITO", itens: 3 });
  });

  it("muda de uso quando compatível; trocar para o mesmo uso nunca falha", async () => {
    const m = montarMundoDeCadastros();
    const c = await criarCategoria(m.depsCategorias, { nome: "Robótica", uso: "ITEM" });
    m.categorias.usos.set(c.id, { itens: 4, equipamentos: 0 });
    expect((await atualizarCategoria(m.depsCategorias, c.id, { uso: "ITEM" })).uso).toBe("ITEM");
    expect((await atualizarCategoria(m.depsCategorias, c.id, { uso: "AMBOS" })).uso).toBe("AMBOS");
    m.categorias.usos.set(c.id, { itens: 4, equipamentos: 4 });
    expect((await atualizarCategoria(m.depsCategorias, c.id, { uso: "EQUIPAMENTO" })).uso).toBe("EQUIPAMENTO");
  });
});

describe("categoria: exclusão e log", () => {
  it("nunca exclui o que itens usam; a mensagem diz quantos são equipamentos do catálogo", async () => {
    const m = montarMundoDeCadastros();
    const c = await criarCategoria(m.depsCategorias, { nome: "Robótica" });
    m.categorias.usos.set(c.id, { itens: 3, equipamentos: 1 });
    const erro = await erroDe(excluirCategoria(m.depsCategorias, c.id));
    expect(erro.status).toBe(409);
    expect(erro.corpo).toMatchObject({ error: "EM_USO", usos: { itens: 3, movimentacoes: 0 }, equipamentos: 1 });
    expect(String((erro.corpo as { message: string }).message)).toContain("3 itens (1 deles é equipamento do catálogo)");

    m.categorias.usos.set(c.id, { itens: 3, equipamentos: 3 });
    expect(String(((await erroDe(excluirCategoria(m.depsCategorias, c.id))).corpo as { message: string }).message)).toContain("3 deles são equipamentos");

    m.categorias.usos.clear();
    await excluirCategoria(m.depsCategorias, c.id);
    expect((await erroDe(excluirCategoria(m.depsCategorias, c.id))).status).toBe(404);
  });

  it("registra criar, editar (com slug e uso) e excluir no log", async () => {
    const m = montarMundoDeCadastros();
    const c = await criarCategoria(m.depsCategorias, { nome: "Robótica", uso: "AMBOS" });
    await atualizarCategoria(m.depsCategorias, c.id, { slug: "robo", uso: "ITEM" });
    await atualizarCategoria(m.depsCategorias, c.id, { slug: "robo" }); // nada mudou: não registra
    await excluirCategoria(m.depsCategorias, c.id);
    const eventos = m.eventos.filter(Boolean);
    expect(eventos.map((e) => e?.acao)).toEqual(["CRIACAO", "EDICAO", "EXCLUSAO"]);
    expect(eventos[1]?.resumo).toBe("Slug: de robotica para robo; Uso: de AMBOS para ITEM");
  });

  it("404 ao editar uma categoria que não existe", async () => {
    const m = montarMundoDeCadastros();
    expect((await erroDe(atualizarCategoria(m.depsCategorias, 9, { ativo: false }))).status).toBe(404);
  });
});
