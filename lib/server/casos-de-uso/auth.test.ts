import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import { hashDoToken, alterarSenha, atualizarPerfil, autenticar, login, logout } from "./auth";
import { montarMundoEmMemoria } from "@/lib/server/testes/memoria";

const SENHA = "Segredo123";

async function mundoComAna() {
  const m = montarMundoEmMemoria();
  const ana = await m.usuarios.semear({ nome: "Ana Souza", email: "Ana@Empresa.com.br", senha: SENHA, perfil: "EDITOR" });
  return { ...m, ana };
}

async function erroDe(promessa: Promise<unknown>): Promise<ErroHttp> {
  try {
    await promessa;
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroHttp);
    return erro as ErroHttp;
  }
  throw new Error("deveria falhar");
}

describe("login", () => {
  it("abre a sessão, devolve o usuário sem senha nem hash e guarda só o hash do token", async () => {
    const { deps, sessoes } = await mundoComAna();
    const r = await login(deps, "ana@empresa.com.br", SENHA, "1.1.1.1");
    expect(r.usuario).toEqual({ id: 1, nome: "Ana Souza", email: "Ana@Empresa.com.br", profissao: null, perfil: "EDITOR" });
    expect(JSON.stringify(r.usuario)).not.toMatch(/scrypt|senha/i);
    expect(sessoes.sessoes).toHaveLength(1);
    expect(sessoes.sessoes[0].tokenHash).toBe(hashDoToken(r.token));
    expect(sessoes.sessoes[0].tokenHash).not.toContain(r.token);
    expect(r.token.length).toBeGreaterThanOrEqual(43); // 256 bits em base64url
  });

  it("não diferencia maiúsculas no e-mail", async () => {
    const { deps } = await mundoComAna();
    await expect(login(deps, "  ANA@EMPRESA.COM.BR ", SENHA, "ip")).resolves.toBeTruthy();
  });

  it("responde a mesma mensagem para senha errada e e-mail desconhecido", async () => {
    const { deps } = await mundoComAna();
    const errada = await erroDe(login(deps, "ana@empresa.com.br", "outra", "ip"));
    const desconhecido = await erroDe(login(deps, "ninguem@empresa.com.br", SENHA, "ip"));
    expect(errada.status).toBe(401);
    expect(errada.corpo).toEqual(desconhecido.corpo);
    expect(errada.corpo).toMatchObject({ error: "CREDENCIAIS_INVALIDAS", message: "E-mail ou senha inválidos." });
  });

  it("recusa usuário inativo, mesmo com a senha certa", async () => {
    const { deps, usuarios } = await mundoComAna();
    usuarios.registros[0].ativo = false;
    expect((await erroDe(login(deps, "ana@empresa.com.br", SENHA, "ip"))).status).toBe(401);
  });

  it("recusa usuário só com nome (sem e-mail nem senha)", async () => {
    const { deps, usuarios } = await mundoComAna();
    await usuarios.semear({ nome: "Só Nome" });
    expect((await erroDe(login(deps, "so.nome@empresa.com.br", SENHA, "ip"))).status).toBe(401);
  });

  it("freia a adivinhação: a 6ª falha seguida do mesmo e-mail e IP é 429 com Retry-After", async () => {
    const { deps } = await mundoComAna();
    for (let i = 0; i < 5; i++) {
      expect((await erroDe(login(deps, "ana@empresa.com.br", "errada", "9.9.9.9"))).status).toBe(401);
    }
    const sexta = await erroDe(login(deps, "ana@empresa.com.br", SENHA, "9.9.9.9"));
    expect(sexta.status).toBe(429);
    expect(sexta.corpo).toMatchObject({ error: "MUITAS_TENTATIVAS" });
    expect(Number(sexta.cabecalhos["Retry-After"])).toBeGreaterThan(0);
    // outro endereço não é afetado
    await expect(login(deps, "ana@empresa.com.br", SENHA, "8.8.8.8")).resolves.toBeTruthy();
  });

  it("a sessão dura SESSAO_HORAS (8 por padrão)", async () => {
    const { deps } = await mundoComAna();
    const antes = Date.now();
    const r = await login({ ...deps, agora: () => antes }, "ana@empresa.com.br", SENHA, "ip");
    expect(r.expiraEm.getTime() - antes).toBe(8 * 3600 * 1000);
  });
});

describe("autenticar e logout", () => {
  it("reconhece o token e o esquece no logout", async () => {
    const { deps } = await mundoComAna();
    const { token } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    expect((await autenticar(deps, token))?.nome).toBe("Ana Souza");
    await logout(deps, token);
    expect(await autenticar(deps, token)).toBeNull();
  });

  it("recusa um token inventado", async () => {
    const { deps } = await mundoComAna();
    expect(await autenticar(deps, "token-inventado")).toBeNull();
  });

  it("recusa sessão vencida", async () => {
    const { deps, sessoes } = await mundoComAna();
    const { token } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    sessoes.agora = () => Date.now() + 9 * 3600 * 1000;
    expect(await autenticar(deps, token)).toBeNull();
  });

  it("inativar o usuário derruba a sessão na hora", async () => {
    const { deps, usuarios } = await mundoComAna();
    const { token } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    usuarios.registros[0].ativo = false;
    expect(await autenticar(deps, token)).toBeNull();
  });

  it("uma troca de perfil vale na requisição seguinte (o perfil vem do banco)", async () => {
    const { deps, usuarios } = await mundoComAna();
    const { token } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    usuarios.registros[0].perfil = "ADMIN";
    expect((await autenticar(deps, token))?.perfil).toBe("ADMIN");
  });
});

describe("atualizarPerfil", () => {
  it("muda nome e profissão e registra no log", async () => {
    const { deps, ana, eventos } = await mundoComAna();
    const r = await atualizarPerfil(deps, ana.id, { nome: "Ana Maria", profissao: "Engenheira" });
    expect(r).toMatchObject({ nome: "Ana Maria", profissao: "Engenheira" });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.resumo).toMatch(/^Alterou o próprio perfil\./);
  });

  it("limpa a profissão com null e não mexe no resto com corpo vazio", async () => {
    const { deps, ana } = await mundoComAna();
    await atualizarPerfil(deps, ana.id, { profissao: "X" });
    expect((await atualizarPerfil(deps, ana.id, { profissao: null })).profissao).toBeNull();
    expect((await atualizarPerfil(deps, ana.id, {})).nome).toBe("Ana Souza");
  });

  it("recusa nome já existente (409 USUARIO_DUPLICADO)", async () => {
    const { deps, ana, usuarios } = await mundoComAna();
    await usuarios.semear({ nome: "Bruno" });
    const erro = await erroDe(atualizarPerfil(deps, ana.id, { nome: "bruno" }));
    expect(erro.status).toBe(409);
    expect(erro.corpo).toMatchObject({ error: "USUARIO_DUPLICADO" });
  });

  it("recusa renomear quem já está no histórico (409 EM_USO), mas deixa editar a profissão", async () => {
    const { deps, ana, usuarios } = await mundoComAna();
    usuarios.usos.set("ana souza", { itens: 2, movimentacoes: 5 });
    const erro = await erroDe(atualizarPerfil(deps, ana.id, { nome: "Outro Nome" }));
    expect(erro.status).toBe(409);
    expect(erro.corpo).toMatchObject({ error: "EM_USO", usos: { itens: 2, movimentacoes: 5 } });
    expect((await atualizarPerfil(deps, ana.id, { profissao: "Analista" })).profissao).toBe("Analista");
  });
});

describe("alterarSenha", () => {
  const dados = { senhaAtual: SENHA, novaSenha: "NovaSenha456", confirmacao: "NovaSenha456" };

  it("troca a senha: a nova entra, a antiga não, e só o hash é guardado", async () => {
    const { deps, ana, usuarios } = await mundoComAna();
    const { token, usuario } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    await alterarSenha(deps, usuario, dados, token, "ip");
    expect(usuarios.registros[0].senhaHash).toMatch(/^scrypt\$/);
    expect(usuarios.registros[0].senhaHash).not.toContain("NovaSenha456");
    await expect(login(deps, "ana@empresa.com.br", "NovaSenha456", "ip")).resolves.toBeTruthy();
    expect((await erroDe(login(deps, "ana@empresa.com.br", SENHA, "ip"))).status).toBe(401);
    expect(ana.id).toBe(usuario.id);
  });

  it("encerra as outras sessões do usuário, mantém a atual e não toca nas de outros", async () => {
    const { deps, usuarios } = await mundoComAna();
    await usuarios.semear({ nome: "Bruno", email: "bruno@empresa.com.br", senha: SENHA });
    const atual = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    const outra = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    const doBruno = await login(deps, "bruno@empresa.com.br", SENHA, "ip");
    await alterarSenha(deps, atual.usuario, dados, atual.token, "ip");
    expect(await autenticar(deps, atual.token)).not.toBeNull();
    expect(await autenticar(deps, outra.token)).toBeNull();
    expect(await autenticar(deps, doBruno.token)).not.toBeNull();
  });

  it("senha atual errada é 422 (não 401) e nada muda", async () => {
    const { deps, usuarios } = await mundoComAna();
    const { usuario } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    const antes = usuarios.registros[0].senhaHash;
    const erro = await erroDe(alterarSenha(deps, usuario, { ...dados, senhaAtual: "errada123" }, undefined, "ip"));
    expect(erro.status).toBe(422);
    expect(erro.corpo).toMatchObject({ error: "SENHA_ATUAL_INCORRETA" });
    expect(usuarios.registros[0].senhaHash).toBe(antes);
  });

  it("recusa confirmação diferente, senha igual ao e-mail, fraca e igual à atual", async () => {
    const { deps } = await mundoComAna();
    const { usuario } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    expect((await erroDe(alterarSenha(deps, usuario, { ...dados, confirmacao: "Outra12345" }, undefined, "ip"))).corpo).toMatchObject({
      error: "CONFIRMACAO_DIFERENTE",
    });
    const igualAoEmail = await erroDe(
      alterarSenha(deps, usuario, { senhaAtual: SENHA, novaSenha: usuario.email, confirmacao: usuario.email }, undefined, "ip"),
    );
    expect(igualAoEmail.corpo).toMatchObject({ error: "SENHA_FRACA" });
    for (const fraca of ["curta1", "somenteletras", "12345678"]) {
      const e = await erroDe(alterarSenha(deps, usuario, { senhaAtual: SENHA, novaSenha: fraca, confirmacao: fraca }, undefined, "ip"));
      expect(e.corpo).toMatchObject({ error: "SENHA_FRACA" });
    }
    const igual = await erroDe(alterarSenha(deps, usuario, { senhaAtual: SENHA, novaSenha: SENHA, confirmacao: SENHA }, undefined, "ip"));
    expect(igual.corpo).toMatchObject({ error: "SENHA_FRACA", message: "A nova senha deve ser diferente da atual." });
  });

  it("freia senhas atuais erradas repetidas (429) e a certa zera a contagem", async () => {
    const { deps } = await mundoComAna();
    const { usuario } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    for (let i = 0; i < 4; i++) {
      await erroDe(alterarSenha(deps, usuario, { ...dados, senhaAtual: "errada123" }, undefined, "ip"));
    }
    await alterarSenha(deps, usuario, dados, undefined, "ip"); // a certa zera
    for (let i = 0; i < 5; i++) {
      await erroDe(alterarSenha(deps, usuario, { ...dados, senhaAtual: "errada123" }, undefined, "ip"));
    }
    const bloqueado = await erroDe(alterarSenha(deps, usuario, { ...dados, senhaAtual: "NovaSenha456" }, undefined, "ip"));
    expect(bloqueado.status).toBe(429);
  });

  it("registra no log só que aconteceu, sem a senha", async () => {
    const { deps, eventos } = await mundoComAna();
    const { usuario } = await login(deps, "ana@empresa.com.br", SENHA, "ip");
    await alterarSenha(deps, usuario, dados, undefined, "ip");
    expect(JSON.stringify(eventos)).not.toContain("NovaSenha456");
    expect(JSON.stringify(eventos)).not.toContain(SENHA);
    expect(eventos.at(-1)?.resumo).toBe("Alterou a própria senha.");
  });
});
