import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import {
  SESSAO_COOKIE,
  cookieDeSaida,
  cookieDeSessao,
  ehLeitura,
  exigirOrigemPermitida,
  ipDoCliente,
  lerCookie,
} from "./cliente";

describe("lerCookie", () => {
  it("acha um cookie entre vários e decodifica o valor", () => {
    expect(lerCookie("a=1; estoque_sessao=abc%20def; b=2", SESSAO_COOKIE)).toBe("abc def");
  });
  it("devolve undefined quando não existe, ou o valor é inválido, ou o cabeçalho falta", () => {
    expect(lerCookie("a=1", SESSAO_COOKIE)).toBeUndefined();
    expect(lerCookie("estoque_sessao=%E0%A4%A", SESSAO_COOKIE)).toBeUndefined();
    expect(lerCookie(null, SESSAO_COOKIE)).toBeUndefined();
  });
  it("não confunde com cookie de nome parecido", () => {
    expect(lerCookie("x_estoque_sessao=1", SESSAO_COOKIE)).toBeUndefined();
  });
});

describe("cookies da sessão", () => {
  it("abre com HttpOnly, SameSite=Lax, Path=/ e Max-Age em segundos; Secure só quando pedido", () => {
    const seguro = cookieDeSessao("tok", 8, { seguro: true });
    expect(seguro).toBe("estoque_sessao=tok; Path=/; Max-Age=28800; HttpOnly; SameSite=Lax; Secure");
    expect(cookieDeSessao("tok", 8, { seguro: false })).not.toContain("Secure");
    expect(seguro).toContain("HttpOnly");
  });
  it("apaga com Max-Age=0 e mantém os mesmos atributos", () => {
    const saida = cookieDeSaida({ seguro: true });
    expect(saida).toContain("estoque_sessao=;");
    expect(saida).toContain("Max-Age=0");
    expect(saida).toContain("HttpOnly");
    expect(saida).toContain("Secure");
  });
});

describe("ipDoCliente", () => {
  const h = (valor?: string, real?: string) =>
    new Headers({ ...(valor ? { "x-forwarded-for": valor } : {}), ...(real ? { "x-real-ip": real } : {}) });

  it("com 1 proxy confiável, o IP é o último de X-Forwarded-For (o que o Kong acrescentou)", () => {
    expect(ipDoCliente(h("6.6.6.6, 200.1.1.1"), 1)).toBe("200.1.1.1");
  });
  it("o cliente não escolhe o próprio IP: valor forjado à esquerda não conta", () => {
    expect(ipDoCliente(h("1.2.3.4, 200.1.1.1"), 1)).toBe("200.1.1.1");
  });
  it("com 2 proxies confiáveis, é o penúltimo", () => {
    expect(ipDoCliente(h("9.9.9.9, 200.1.1.1, 10.0.0.5"), 2)).toBe("200.1.1.1");
  });
  it("com menos itens que proxies, usa o primeiro", () => {
    expect(ipDoCliente(h("200.1.1.1"), 3)).toBe("200.1.1.1");
  });
  it("sem confiar em proxy (0), ignora qualquer cabeçalho", () => {
    expect(ipDoCliente(h("200.1.1.1", "5.5.5.5"), 0)).toBe("desconhecido");
  });
  it("sem X-Forwarded-For, tenta X-Real-IP e depois desiste", () => {
    expect(ipDoCliente(h(undefined, "5.5.5.5"), 1)).toBe("5.5.5.5");
    expect(ipDoCliente(h(), 1)).toBe("desconhecido");
  });
});

describe("exigirOrigemPermitida", () => {
  const permitidas = ["https://lab.exemplo.com.br"];
  const req = (metodo: string, origem?: string) =>
    new Request("http://app.local/v1/x", { method: metodo, headers: origem ? { Origin: origem } : {} });

  it("recusa escrita vinda de outra origem (403 ORIGEM_NAO_PERMITIDA)", () => {
    try {
      exigirOrigemPermitida(req("POST", "https://malicioso.com"), permitidas);
      throw new Error("deveria falhar");
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroHttp);
      expect((erro as ErroHttp).status).toBe(403);
      expect((erro as ErroHttp).corpo).toMatchObject({ error: "ORIGEM_NAO_PERMITIDA" });
    }
  });
  it("aceita a origem permitida, escrita sem Origin e qualquer leitura", () => {
    expect(() => exigirOrigemPermitida(req("POST", "https://lab.exemplo.com.br"), permitidas)).not.toThrow();
    expect(() => exigirOrigemPermitida(req("PATCH"), permitidas)).not.toThrow();
    expect(() => exigirOrigemPermitida(req("GET", "https://qualquer.com"), permitidas)).not.toThrow();
  });
  it("trata GET, HEAD e OPTIONS como leitura", () => {
    expect(["GET", "HEAD", "OPTIONS"].every(ehLeitura)).toBe(true);
    expect(["POST", "PATCH", "DELETE", "PUT"].some(ehLeitura)).toBe(false);
  });
});
