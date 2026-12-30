import { describe, expect, it } from "vitest";
import { CADASTROS } from "@/lib/server/dominio/cadastro";
import { ErroHttp } from "@/lib/server/erros/http";
import { montarMundoDeCadastros } from "@/lib/server/testes/memoria";
import { atualizarCadastro, criarCadastro, excluirCadastro, listarCadastros } from "./cadastros";
import { atualizarProjeto, criarProjeto, excluirProjeto, listarProjetos } from "./projetos";

async function erroDe(promessa: Promise<unknown>): Promise<ErroHttp> {
  try {
    await promessa;
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroHttp);
    return erro as ErroHttp;
  }
  throw new Error("deveria falhar");
}

const SIMPLES = [CADASTROS.fabricante, CADASTROS.localizacao, CADASTROS.unidade];

describe.each(SIMPLES)("cadastro simples: $tipo", (def) => {
  it("cria, lista com busca e filtra por ativo", async () => {
    const m = montarMundoDeCadastros();
    const a = await criarCadastro(m.depsCadastros, def, { nome: "  Alfa  " });
    await criarCadastro(m.depsCadastros, def, { nome: "Beta" });
    expect(a.nome).toBe("Alfa");
    expect((await listarCadastros(m.depsCadastros, def, { busca: "alf" })).map((c) => c.nome)).toEqual(["Alfa"]);
    await atualizarCadastro(m.depsCadastros, def, a.id, { ativo: false });
    expect((await listarCadastros(m.depsCadastros, def, { ativo: true })).map((c) => c.nome)).toEqual(["Beta"]);
    expect((await listarCadastros(m.depsCadastros, def, { ativo: false })).map((c) => c.nome)).toEqual(["Alfa"]);
  });

  it("recusa nome repetido sem diferenciar maiúsculas nem espaços, ao criar e ao editar (409)", async () => {
    const m = montarMundoDeCadastros();
    await criarCadastro(m.depsCadastros, def, { nome: "Alfa" });
    const b = await criarCadastro(m.depsCadastros, def, { nome: "Beta" });
    const ao_criar = await erroDe(criarCadastro(m.depsCadastros, def, { nome: "  ALFA " }));
    expect(ao_criar.status).toBe(409);
    expect(ao_criar.corpo).toMatchObject({ error: def.duplicada.error, message: def.duplicada.message });
    const ao_editar = await erroDe(atualizarCadastro(m.depsCadastros, def, b.id, { nome: "alfa" }));
    expect(ao_editar.corpo).toMatchObject({ error: def.duplicada.error });
  });

  it("renomear para o mesmo nome com outra caixa é permitido", async () => {
    const m = montarMundoDeCadastros();
    const a = await criarCadastro(m.depsCadastros, def, { nome: "alfa" });
    expect((await atualizarCadastro(m.depsCadastros, def, a.id, { nome: "Alfa" })).nome).toBe("Alfa");
  });

  it("registra criar, editar e excluir no log, e não registra edição que não mudou nada", async () => {
    const m = montarMundoDeCadastros();
    const a = await criarCadastro(m.depsCadastros, def, { nome: "Alfa" });
    await atualizarCadastro(m.depsCadastros, def, a.id, { nome: "Alfa 2" });
    await atualizarCadastro(m.depsCadastros, def, a.id, { nome: "Alfa 2" });
    await excluirCadastro(m.depsCadastros, def, a.id);
    const registrados = m.eventos.filter(Boolean);
    expect(registrados.map((e) => e?.acao)).toEqual(["CRIACAO", "EDICAO", "EXCLUSAO"]);
    expect(registrados.every((e) => e?.entidade === def.tipo)).toBe(true);
    expect(registrados[1]?.resumo).toBe("Nome: de Alfa para Alfa 2");
  });

  it("nunca exclui o que itens usam (409 EM_USO com as contagens); exclui o que ninguém usa; depois 404", async () => {
    const m = montarMundoDeCadastros();
    const a = await criarCadastro(m.depsCadastros, def, { nome: "Alfa" });
    const chave = `${def.tipo}:alfa`;
    m.cadastros.usos.set(chave, { itens: 3, movimentacoes: 0 });
    const erro = await erroDe(excluirCadastro(m.depsCadastros, def, a.id));
    expect(erro.status).toBe(409);
    expect(erro.corpo).toMatchObject({ error: "EM_USO", usos: { itens: 3, movimentacoes: 0 } });
    expect(String((erro.corpo as { message: string }).message)).toContain("3 itens");
    expect(await listarCadastros(m.depsCadastros, def, {})).toHaveLength(1);

    m.cadastros.usos.clear();
    await excluirCadastro(m.depsCadastros, def, a.id);
    expect((await erroDe(excluirCadastro(m.depsCadastros, def, a.id))).status).toBe(404);
  });

  it("404 ao editar um id que não existe", async () => {
    const m = montarMundoDeCadastros();
    const erro = await erroDe(atualizarCadastro(m.depsCadastros, def, 999, { ativo: false }));
    expect(erro.status).toBe(404);
    expect(def.naoEncontrada(999)).toContain("999");
  });
});

describe("renomear atinge o texto dos itens (fabricante, localização e unidade)", () => {
  it.each([CADASTROS.fabricante, CADASTROS.localizacao, CADASTROS.unidade])("$tipo", async (def) => {
    const m = montarMundoDeCadastros();
    const a = await criarCadastro(m.depsCadastros, def, { nome: "Antigo" });
    await atualizarCadastro(m.depsCadastros, def, a.id, { nome: "Novo" });
    expect(m.cadastros.renomeadosNosItens).toEqual([[def.tipo, "Antigo", "Novo"]]);
  });
});

describe("unidade e a quantidade fracionada (ADR 0014)", () => {
  const def = CADASTROS.unidade;

  it("sem `fracionavel`, medida contínua conhecida nasce fracionável e as demais só aceitam inteiros", async () => {
    const m = montarMundoDeCadastros();
    expect((await criarCadastro(m.depsCadastros, def, { nome: "M" })).fracionavel).toBe(true);
    expect((await criarCadastro(m.depsCadastros, def, { nome: "kg" })).fracionavel).toBe(true);
    expect((await criarCadastro(m.depsCadastros, def, { nome: "UN" })).fracionavel).toBe(false);
    expect((await criarCadastro(m.depsCadastros, def, { nome: "CX" })).fracionavel).toBe(false);
  });

  it("com `fracionavel` informado, vale o informado", async () => {
    const m = montarMundoDeCadastros();
    expect((await criarCadastro(m.depsCadastros, def, { nome: "PC", fracionavel: true })).fracionavel).toBe(true);
    expect((await criarCadastro(m.depsCadastros, def, { nome: "L", fracionavel: false })).fracionavel).toBe(false);
  });

  it("não volta a aceitar só inteiros havendo saldo ou movimentação fracionados (409 com a unidade)", async () => {
    const m = montarMundoDeCadastros();
    const u = await criarCadastro(m.depsCadastros, def, { nome: "M" });
    m.cadastros.unidadesComFracao.add("m");
    const erro = await erroDe(atualizarCadastro(m.depsCadastros, def, u.id, { fracionavel: false }));
    expect(erro.status).toBe(409);
    expect(erro.corpo).toMatchObject({ error: "UNIDADE_COM_QUANTIDADE_FRACIONADA", unidade: "M" });
    m.cadastros.unidadesComFracao.clear();
    expect((await atualizarCadastro(m.depsCadastros, def, u.id, { fracionavel: false })).fracionavel).toBe(false);
  });

  it("registra a mudança de `fracionavel` no log como Permite fração", async () => {
    const m = montarMundoDeCadastros();
    const u = await criarCadastro(m.depsCadastros, def, { nome: "PC" });
    await atualizarCadastro(m.depsCadastros, def, u.id, { fracionavel: true });
    expect(m.eventos.at(-1)?.resumo).toBe("Permite fração: de não para sim");
  });

});

describe("projeto", () => {
  it("cria com código, nome e responsável opcional; edita e limpa o responsável; busca em código, nome e responsável", async () => {
    const m = montarMundoDeCadastros();
    const p = await criarProjeto(m.depsProjetos, { codigo: " P-1 ", nome: "Robô", responsavel: " Ana " });
    expect(p).toMatchObject({ codigo: "P-1", nome: "Robô", responsavel: "Ana", ativo: true });
    await criarProjeto(m.depsProjetos, { codigo: "P-2", nome: "Esteira" });
    expect((await listarProjetos(m.depsProjetos, { busca: "ana" })).map((x) => x.codigo)).toEqual(["P-1"]);
    expect((await listarProjetos(m.depsProjetos, {})).map((x) => x.codigo)).toEqual(["P-1", "P-2"]);
    expect((await atualizarProjeto(m.depsProjetos, p.id, { responsavel: null })).responsavel).toBeNull();
    expect((await atualizarProjeto(m.depsProjetos, p.id, { codigo: "P-9", nome: "Robô 2", ativo: false })).codigo).toBe("P-9");
  });

  it("recusa nome repetido e código que só difere na caixa; diz qual dos dois bateu", async () => {
    const m = montarMundoDeCadastros();
    await criarProjeto(m.depsProjetos, { codigo: "P-1", nome: "Robô" });
    const nome = await erroDe(criarProjeto(m.depsProjetos, { codigo: "P-2", nome: "  robô " }));
    expect(nome.corpo).toMatchObject({ error: "PROJETO_DUPLICADO", message: "Já existe um projeto com este nome." });
    const codigo = await erroDe(criarProjeto(m.depsProjetos, { codigo: "p-1", nome: "Outro" }));
    expect(codigo.corpo).toMatchObject({ error: "PROJETO_DUPLICADO", message: "Já existe um projeto com este código." });
  });

  it("recusa código ou nome repetidos também ao editar", async () => {
    const m = montarMundoDeCadastros();
    await criarProjeto(m.depsProjetos, { codigo: "P-1", nome: "Robô" });
    const b = await criarProjeto(m.depsProjetos, { codigo: "P-2", nome: "Esteira" });
    expect((await erroDe(atualizarProjeto(m.depsProjetos, b.id, { codigo: "P-1" }))).status).toBe(409);
    expect((await erroDe(atualizarProjeto(m.depsProjetos, b.id, { nome: "ROBÔ" }))).status).toBe(409);
  });

  it("nunca exclui projeto que itens ou movimentações usam (409 com as contagens); exclui o livre; log com código e nome", async () => {
    const m = montarMundoDeCadastros();
    const p = await criarProjeto(m.depsProjetos, { codigo: "P-1", nome: "Robô" });
    m.projetos.usos.set(p.id, { itens: 2, movimentacoes: 5 });
    const erro = await erroDe(excluirProjeto(m.depsProjetos, p.id));
    expect(erro.corpo).toMatchObject({ error: "EM_USO", usos: { itens: 2, movimentacoes: 5 } });
    expect(String((erro.corpo as { message: string }).message)).toContain('O projeto "P-1" está em uso por 2 itens e 5 movimentações');
    m.projetos.usos.clear();
    await excluirProjeto(m.depsProjetos, p.id);
    expect(m.eventos.at(-1)).toMatchObject({ acao: "EXCLUSAO", entidade: "projeto", rotulo: "P-1 — Robô" });
    expect((await erroDe(excluirProjeto(m.depsProjetos, p.id))).status).toBe(404);
  });

  it("404 ao editar um projeto inexistente", async () => {
    const m = montarMundoDeCadastros();
    expect((await erroDe(atualizarProjeto(m.depsProjetos, 9, { ativo: false }))).status).toBe(404);
  });
});
