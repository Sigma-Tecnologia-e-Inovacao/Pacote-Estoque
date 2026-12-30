import { beforeEach, describe, expect, it, vi } from "vitest";
import { montarMundoEmMemoria } from "@/lib/server/testes/memoria";
import { login } from "@/lib/server/casos-de-uso/auth";
import { AtorDaRequisicao } from "@/lib/server/auditoria/ator";

const mundo = vi.hoisted(() => ({ atual: null as unknown }));

vi.mock("./dependencias", () => ({ depsDeAuth: () => mundo.atual }));
vi.mock("@/lib/server/config", () => ({
  obterConfig: () => ({ origensPermitidas: ["https://lab.exemplo.com.br"] }),
}));

import { rota, rotaPublica } from "./rota";

const SENHA = "Segredo123";
let m: ReturnType<typeof montarMundoEmMemoria>;
let tokenEditor = "";
let tokenVisualizador = "";
let tokenAdmin = "";

beforeEach(async () => {
  m = montarMundoEmMemoria();
  mundo.atual = m.deps;
  await m.usuarios.semear({ nome: "Edi", email: "edi@x.com", senha: SENHA, perfil: "EDITOR" });
  await m.usuarios.semear({ nome: "Vis", email: "vis@x.com", senha: SENHA, perfil: "VISUALIZADOR" });
  await m.usuarios.semear({ nome: "Adm", email: "adm@x.com", senha: SENHA, perfil: "ADMIN" });
  tokenEditor = (await login(m.deps, "edi@x.com", SENHA, "ip")).token;
  tokenVisualizador = (await login(m.deps, "vis@x.com", SENHA, "ip")).token;
  tokenAdmin = (await login(m.deps, "adm@x.com", SENHA, "ip")).token;
});

const pedido = (metodo: string, token?: string, origem?: string) =>
  new Request("http://app.local/v1/x", {
    method: metodo,
    headers: { ...(token ? { Cookie: `estoque_sessao=${token}` } : {}), ...(origem ? { Origin: origem } : {}) },
  });

const ok = () => Response.json({ ok: true });

describe("rota(): sessão e perfil", () => {
  it("sem cookie ou com cookie inventado: 401 NAO_AUTENTICADO", async () => {
    const r = rota({}, ok);
    for (const req of [pedido("GET"), pedido("GET", "inventado")]) {
      const resposta = await r(req, undefined);
      expect(resposta.status).toBe(401);
      expect(await resposta.json()).toMatchObject({ error: "NAO_AUTENTICADO" });
    }
  });

  it("padrão da develop: Visualizador lê (GET) mas toda escrita é 403", async () => {
    const r = rota({}, ok);
    expect((await r(pedido("GET", tokenVisualizador), undefined)).status).toBe(200);
    for (const metodo of ["POST", "PATCH", "DELETE", "PUT"]) {
      const resposta = await r(pedido(metodo, tokenVisualizador), undefined);
      expect(resposta.status).toBe(403);
      expect(await resposta.json()).toMatchObject({ error: "ACESSO_NEGADO" });
    }
  });

  it("Editor escreve, mas não passa em rota de ADMIN; Admin faz tudo", async () => {
    expect((await rota({}, ok)(pedido("POST", tokenEditor), undefined)).status).toBe(200);
    const soAdmin = rota({ perfil: "ADMIN" }, ok);
    expect((await soAdmin(pedido("GET", tokenEditor), undefined)).status).toBe(403);
    expect((await soAdmin(pedido("GET", tokenVisualizador), undefined)).status).toBe(403);
    expect((await soAdmin(pedido("POST", tokenAdmin), undefined)).status).toBe(200);
  });

  it("perfil mínimo explícito vale também para leitura (responsáveis: EDITOR)", async () => {
    const r = rota({ perfil: "EDITOR" }, ok);
    expect((await r(pedido("GET", tokenVisualizador), undefined)).status).toBe(403);
    expect((await r(pedido("GET", tokenEditor), undefined)).status).toBe(200);
  });

  it("a mudança de perfil vale na requisição seguinte", async () => {
    const r = rota({ perfil: "ADMIN" }, ok);
    expect((await r(pedido("GET", tokenEditor), undefined)).status).toBe(403);
    m.usuarios.registros[0].perfil = "ADMIN";
    expect((await r(pedido("GET", tokenEditor), undefined)).status).toBe(200);
  });
});

describe("rota(): Origin", () => {
  it("recusa escrita de outra origem mesmo com cookie válido, antes de olhar a sessão", async () => {
    const r = rota({}, ok);
    const resposta = await r(pedido("POST", tokenEditor, "https://malicioso.com"), undefined);
    expect(resposta.status).toBe(403);
    expect(await resposta.json()).toMatchObject({ error: "ORIGEM_NAO_PERMITIDA" });
    // sem cookie, também 403 de origem (e não 401): a checagem vem primeiro
    expect((await r(pedido("POST", undefined, "https://malicioso.com"), undefined)).status).toBe(403);
  });
  it("aceita a origem da aplicação e leitura de qualquer origem", async () => {
    const r = rota({}, ok);
    expect((await r(pedido("POST", tokenEditor, "https://lab.exemplo.com.br"), undefined)).status).toBe(200);
    expect((await r(pedido("GET", tokenEditor, "https://outra.com"), undefined)).status).toBe(200);
  });
});

describe("rota(): contexto do handler", () => {
  it("roda o handler com o usuário como ator da requisição e entrega o token da sessão", async () => {
    let ator: string | undefined;
    let tokenVisto = "";
    const r = rota({}, ({ token, usuario }) => {
      ator = AtorDaRequisicao.atual()?.email;
      tokenVisto = token;
      expect(usuario.email).toBe("edi@x.com");
      return ok();
    });
    await r(pedido("GET", tokenEditor), undefined);
    expect(ator).toBe("edi@x.com");
    expect(tokenVisto).toBe(tokenEditor);
    expect(AtorDaRequisicao.atual()).toBeUndefined(); // fora da requisição fica vazio
  });

  it("repassa o contexto de rota do Next (params)", async () => {
    const r = rota<{ params: Promise<{ id: string }> }>({}, async ({ contexto }) =>
      Response.json({ id: (await contexto.params).id }),
    );
    const resposta = await r(pedido("GET", tokenEditor), { params: Promise.resolve({ id: "7" }) });
    expect(await resposta.json()).toEqual({ id: "7" });
  });
});

describe("rotaPublica()", () => {
  it("não pede sessão e ainda trata os erros", async () => {
    expect((await rotaPublica(ok)(pedido("POST"), undefined)).status).toBe(200);
    const falha = rotaPublica(() => {
      throw new Error("boom");
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await falha(pedido("GET"), undefined)).status).toBe(500);
    log.mockRestore();
  });
});
