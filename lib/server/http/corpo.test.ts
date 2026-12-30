import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import { lerBytesComLimite, lerCorpoJson } from "./corpo";

const LIMITE = 1024;
const corpo = JSON.stringify({ nome: "Parafuso" });

function pedido(conteudo: BodyInit | null, cabecalhos: Record<string, string> = {}): Request {
  return new Request("http://app.local/v1/teste", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...cabecalhos },
    body: conteudo,
    // @ts-expect-error necessário no Node para corpo em stream
    duplex: "half",
  });
}

async function erroDe(promessa: Promise<unknown>): Promise<ErroHttp> {
  try {
    await promessa;
  } catch (erro) {
    return erro as ErroHttp;
  }
  throw new Error("deveria falhar");
}

describe("lerCorpoJson", () => {
  it("lê um corpo JSON comum", async () => {
    expect(await lerCorpoJson(pedido(corpo), { limiteBytes: LIMITE })).toEqual({ nome: "Parafuso" });
  });

  it.each([
    ["br", brotliCompressSync(corpo)],
    ["gzip", gzipSync(corpo)],
    ["deflate", deflateSync(corpo)],
  ])("recusa corpo %s com 415, sem descomprimir", async (codificacao, bytes) => {
    const erro = await erroDe(lerCorpoJson(pedido(bytes, { "Content-Encoding": codificacao }), { limiteBytes: LIMITE }));
    expect(erro.status).toBe(415);
  });

  it("aceita Content-Encoding identity", async () => {
    expect(await lerCorpoJson(pedido(corpo, { "Content-Encoding": "identity" }), { limiteBytes: LIMITE })).toEqual({
      nome: "Parafuso",
    });
  });

  it("recusa com 413 pelo Content-Length declarado, antes de ler", async () => {
    const erro = await erroDe(
      lerCorpoJson(pedido(corpo, { "Content-Length": String(LIMITE + 1) }), { limiteBytes: LIMITE }),
    );
    expect(erro.status).toBe(413);
  });

  it("recusa com 413 quando o corpo real passa do limite, mesmo sem Content-Length", async () => {
    const grande = new ReadableStream<Uint8Array>({
      start(controle) {
        const pedaco = new TextEncoder().encode("x".repeat(400));
        for (let i = 0; i < 10; i++) controle.enqueue(pedaco);
        controle.close();
      },
    });
    const erro = await erroDe(lerCorpoJson(pedido(grande), { limiteBytes: LIMITE }));
    expect(erro.status).toBe(413);
  });

  it("para de ler no limite (não consome o resto do stream)", async () => {
    let enviados = 0;
    const infinito = new ReadableStream<Uint8Array>({
      pull(controle) {
        enviados++;
        controle.enqueue(new TextEncoder().encode("x".repeat(512)));
      },
    });
    const erro = await erroDe(lerBytesComLimite(pedido(infinito), LIMITE));
    expect(erro.status).toBe(413);
    expect(enviados).toBeLessThan(10);
  });

  it("recusa tipo diferente de application/json com 415", async () => {
    const erro = await erroDe(
      lerCorpoJson(pedido("a=1", { "Content-Type": "application/x-www-form-urlencoded" }), { limiteBytes: LIMITE }),
    );
    expect(erro.status).toBe(415);
  });

  it("JSON malformado dá 400", async () => {
    const erro = await erroDe(lerCorpoJson(pedido("{nome:"), { limiteBytes: LIMITE }));
    expect(erro.status).toBe(400);
  });

  it("corpo vazio: 400, ou undefined quando a rota permite", async () => {
    const erro = await erroDe(lerCorpoJson(pedido(null), { limiteBytes: LIMITE }));
    expect(erro.status).toBe(400);
    expect(await lerCorpoJson(pedido(null), { limiteBytes: LIMITE, permitirVazio: true })).toBeUndefined();
  });
});
