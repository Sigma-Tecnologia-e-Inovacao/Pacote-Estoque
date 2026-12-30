import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import { montarMundoEmMemoria } from "@/lib/server/testes/memoria";
import { autenticar, login } from "./auth";
import { atualizarUsuario, criarUsuario, excluirUsuario, listarResponsaveis, listarUsuarios } from "./usuarios";

const SENHA = "Segredo123";

async function erroDe(promessa: Promise<unknown>): Promise<ErroHttp> {
  try {
    await promessa;
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroHttp);
    return erro as ErroHttp;
  }
  throw new Error("deveria falhar");
}

const novo = { nome: "Carlos Lima", email: "Carlos@Empresa.com.br", profissao: "Técnico", perfil: "EDITOR" as const, senha: SENHA };

describe("criarUsuario", () => {
  it("cria com e-mail em minúsculas, guarda só o hash e o novo usuário entra com a senha inicial", async () => {
    const m = montarMundoEmMemoria();
    const criado = await criarUsuario(m.deps, novo);
    expect(criado).toMatchObject({ nome: "Carlos Lima", email: "carlos@empresa.com.br", perfil: "EDITOR", temAcesso: true });
    expect(m.usuarios.registros[0].senhaHash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(m.eventos)).not.toContain(SENHA);
    await expect(login(m.deps, "carlos@empresa.com.br", SENHA, "ip")).resolves.toBeTruthy();
  });

  it("recusa nome ou e-mail repetidos, sem diferenciar maiúsculas", async () => {
    const m = montarMundoEmMemoria();
    await criarUsuario(m.deps, novo);
    const nome = await erroDe(criarUsuario(m.deps, { ...novo, email: "outro@empresa.com.br", nome: "CARLOS LIMA" }));
    expect(nome.corpo).toMatchObject({ error: "USUARIO_DUPLICADO" });
    const email = await erroDe(criarUsuario(m.deps, { ...novo, nome: "Outro Nome", email: "CARLOS@empresa.com.br" }));
    expect(email.status).toBe(409);
    expect(email.corpo).toMatchObject({ error: "EMAIL_DUPLICADO" });
  });
});

describe("listar", () => {
  it("filtra por ativo e busca por nome ou e-mail; responsáveis são só id e nome dos ativos", async () => {
    const m = montarMundoEmMemoria();
    await m.usuarios.semear({ nome: "Ana", email: "ana@x.com", senha: SENHA });
    await m.usuarios.semear({ nome: "Bruno", email: "bruno@x.com", senha: SENHA, ativo: false });
    expect((await listarUsuarios(m.deps, { ativo: true })).map((u) => u.nome)).toEqual(["Ana"]);
    expect((await listarUsuarios(m.deps, { busca: "bruno@" })).map((u) => u.nome)).toEqual(["Bruno"]);
    expect(await listarResponsaveis(m.deps)).toEqual([{ id: 1, nome: "Ana" }]);
  });
});

describe("atualizarUsuario", () => {
  it("edita profissão e perfil e pode limpar a profissão", async () => {
    const m = montarMundoEmMemoria();
    const { id } = await criarUsuario(m.deps, novo);
    expect(await atualizarUsuario(m.deps, id, { profissao: "Líder", perfil: "ADMIN" })).toMatchObject({ profissao: "Líder", perfil: "ADMIN" });
    expect((await atualizarUsuario(m.deps, id, { profissao: null })).profissao).toBeNull();
  });

  it("não renomeia quem está no histórico (EM_USO), mas inativa", async () => {
    const m = montarMundoEmMemoria();
    const { id } = await criarUsuario(m.deps, novo);
    m.usuarios.usos.set("carlos lima", { itens: 1, movimentacoes: 3 });
    expect((await erroDe(atualizarUsuario(m.deps, id, { nome: "Outro" }))).corpo).toMatchObject({ error: "EM_USO" });
    expect((await atualizarUsuario(m.deps, id, { ativo: false })).ativo).toBe(false);
  });

  it("inativar ou redefinir a senha encerra as sessões abertas; a senha nova funciona", async () => {
    const m = montarMundoEmMemoria();
    const { id } = await criarUsuario(m.deps, novo);
    const antes = await login(m.deps, "carlos@empresa.com.br", SENHA, "ip");
    await atualizarUsuario(m.deps, id, { senha: "OutraSenha789" });
    expect(await autenticar(m.deps, antes.token)).toBeNull();
    await expect(login(m.deps, "carlos@empresa.com.br", "OutraSenha789", "ip")).resolves.toBeTruthy();
    const depois = await login(m.deps, "carlos@empresa.com.br", "OutraSenha789", "ip");
    await atualizarUsuario(m.deps, id, { ativo: false });
    expect(await autenticar(m.deps, depois.token)).toBeNull();
  });

  it("dá acesso a quem só existia como nome do histórico, reaproveitando o mesmo cadastro", async () => {
    const m = montarMundoEmMemoria();
    const so = await m.usuarios.semear({ nome: "Maria do Histórico" });
    const erro = await erroDe(atualizarUsuario(m.deps, so.id, { email: "maria@empresa.com.br" }));
    expect(erro.status).toBe(400);
    expect(erro.corpo).toMatchObject({ error: "ACESSO_INCOMPLETO" });
    const dado = await atualizarUsuario(m.deps, so.id, { email: "maria@empresa.com.br", senha: SENHA, perfil: "EDITOR" });
    expect(dado).toMatchObject({ id: so.id, temAcesso: true });
    expect(m.usuarios.registros).toHaveLength(1);
  });

  it("404 para um id que não existe", async () => {
    const m = montarMundoEmMemoria();
    expect((await erroDe(atualizarUsuario(m.deps, 99, { ativo: false }))).status).toBe(404);
  });
});

describe("último administrador", () => {
  it("não pode ser inativado, rebaixado nem excluído; com outro admin ativo pode, e o outro vira o último", async () => {
    const m = montarMundoEmMemoria();
    const a = await criarUsuario(m.deps, { ...novo, perfil: "ADMIN" });
    for (const dados of [{ ativo: false }, { perfil: "EDITOR" as const }]) {
      expect((await erroDe(atualizarUsuario(m.deps, a.id, dados))).corpo).toMatchObject({ error: "ULTIMO_ADMIN" });
    }
    expect((await erroDe(excluirUsuario(m.deps, a.id))).corpo).toMatchObject({ error: "ULTIMO_ADMIN" });

    const b = await criarUsuario(m.deps, { ...novo, nome: "Bia", email: "bia@empresa.com.br", perfil: "ADMIN" });
    await atualizarUsuario(m.deps, a.id, { perfil: "EDITOR" });
    expect((await erroDe(atualizarUsuario(m.deps, b.id, { ativo: false }))).corpo).toMatchObject({ error: "ULTIMO_ADMIN" });
  });

  it("um admin inativo não conta como admin", async () => {
    const m = montarMundoEmMemoria();
    await m.usuarios.semear({ nome: "Inativo", email: "i@x.com", senha: SENHA, perfil: "ADMIN", ativo: false });
    const a = await criarUsuario(m.deps, { ...novo, perfil: "ADMIN" });
    expect((await erroDe(atualizarUsuario(m.deps, a.id, { ativo: false }))).corpo).toMatchObject({ error: "ULTIMO_ADMIN" });
  });
});

describe("excluirUsuario", () => {
  it("nunca exclui quem está no histórico; exclui quem ninguém usa e depois dá 404", async () => {
    const m = montarMundoEmMemoria();
    const { id } = await criarUsuario(m.deps, novo);
    m.usuarios.usos.set("carlos lima", { itens: 2, movimentacoes: 0 });
    expect((await erroDe(excluirUsuario(m.deps, id))).corpo).toMatchObject({ error: "EM_USO" });
    expect(m.usuarios.registros).toHaveLength(1);

    m.usuarios.usos.clear();
    await excluirUsuario(m.deps, id);
    expect((await erroDe(excluirUsuario(m.deps, id))).status).toBe(404);
  });
});
