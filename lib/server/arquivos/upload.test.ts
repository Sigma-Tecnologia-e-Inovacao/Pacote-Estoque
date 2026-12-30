import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import { limparTemporarios, pastaTemporaria } from "./midia";
import { receberUpload, type OpcoesDoUpload } from "./upload";

/** O recebimento em streaming de upload (sem Oracle): arquivos de verdade em uma pasta temporária. */
let raiz = "";
beforeEach(async () => {
  raiz = await mkdtemp(join(tmpdir(), "upload-"));
});
afterEach(async () => {
  await rm(raiz, { recursive: true, force: true });
});

const MB = 1024 * 1024;
const opcoes = (extra: Partial<OpcoesDoUpload> = {}): OpcoesDoUpload => ({
  limiteBytes: 10 * MB,
  extensoes: ["mp4", "webm"],
  mensagemDeTipo: "Formato não aceito. Envie um vídeo MP4 ou WebM.",
  raiz,
  ...extra,
});

function pedido(conteudo: Uint8Array | string, nome = "demo.mp4", campos: Record<string, string> = {}, cabecalhos: Record<string, string> = {}): Request {
  const form = new FormData();
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  form.set("arquivo", new Blob([conteudo as BlobPart]), nome);
  return new Request("http://app.local/v1/x", { method: "POST", body: form, headers: cabecalhos });
}

const temporarios = async () => readdir(pastaTemporaria(raiz)).catch(() => [] as string[]);
const recusa = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as ErroHttp);

describe("receberUpload", () => {
  it("grava o arquivo em .tmp (nome gerado pelo servidor) e devolve tamanho, nome e campos", async () => {
    const r = await receberUpload(pedido("conteúdo do vídeo", "Demonstração ção.mp4", { titulo: "Setup", principal: "true" }), opcoes());
    expect(r.nomeOriginal).toBe("Demonstração ção.mp4");
    expect(r.campos).toEqual({ titulo: "Setup", principal: "true" });
    expect(r.tamanho).toBe(Buffer.byteLength("conteúdo do vídeo"));
    expect(r.caminho.startsWith(pastaTemporaria(raiz))).toBe(true);
    expect(r.caminho).not.toContain("Demonstra");
    expect(await readFile(r.caminho, "utf8")).toBe("conteúdo do vídeo");
    expect(await temporarios()).toHaveLength(1);
  });

  it("recebe um arquivo grande em streaming (30 MB) sem erro", async () => {
    const grande = new Uint8Array(30 * MB).fill(7);
    const r = await receberUpload(pedido(grande), opcoes({ limiteBytes: 40 * MB }));
    expect(r.tamanho).toBe(30 * MB);
  }, 30_000);

  it("passou do limite durante a gravação: 413 e o parcial é apagado", async () => {
    const e = await recusa(receberUpload(pedido(new Uint8Array(3 * MB)), opcoes({ limiteBytes: 1 * MB })));
    expect(e).toBeInstanceOf(ErroHttp);
    expect(e).toMatchObject({ status: 413, corpo: { error: "ARQUIVO_GRANDE" } });
    await new Promise((r) => setTimeout(r, 50));
    expect(await temporarios()).toEqual([]);
  });

  it("Content-Length acima do limite é 413 antes de ler o corpo", async () => {
    // Corpo em fluxo, como o do servidor (o corpo de um FormData de teste não aceita cancelamento antes da leitura).
    const req = new Request("http://app.local/v1/x", {
      method: "POST",
      body: new ReadableStream<Uint8Array>({ pull: () => undefined }),
      headers: { "content-type": "multipart/form-data; boundary=abc", "content-length": String(500 * MB) },
      // @ts-expect-error duplex é exigido pelo Node para corpo em fluxo
      duplex: "half",
    });
    const e = await recusa(receberUpload(req, opcoes({ limiteBytes: 1 * MB })));
    expect(e).toMatchObject({ status: 413 });
    expect(await temporarios()).toEqual([]);
  });

  it("extensão fora da lista é 415 antes de gravar um byte", async () => {
    const e = await recusa(receberUpload(pedido("MZ...", "virus.exe"), opcoes()));
    expect(e).toMatchObject({ status: 415, corpo: { error: "TIPO_NAO_PERMITIDO" } });
    expect(String((e as ErroHttp & { corpo: { message: string } }).corpo.message)).toContain(".mp4, .webm");
    expect(await temporarios()).toEqual([]);
  });

  it("não é multipart: 415; Content-Encoding de compressão: 415", async () => {
    const json = new Request("http://app.local/v1/x", { method: "POST", body: "{}", headers: { "content-type": "application/json" } });
    expect(await recusa(receberUpload(json, opcoes()))).toMatchObject({ status: 415, corpo: { error: "TIPO_NAO_ACEITO" } });
    const gz = pedido("x", "a.mp4", {}, { "content-encoding": "gzip" });
    expect(await recusa(receberUpload(gz, opcoes()))).toMatchObject({ status: 415, corpo: { error: "CORPO_COMPRIMIDO_NAO_ACEITO" } });
  });

  it("sem arquivo, com campo de arquivo de outro nome ou com dois arquivos: 400", async () => {
    const semArquivo = new FormData();
    semArquivo.set("titulo", "x");
    const r1 = new Request("http://app.local/v1/x", { method: "POST", body: semArquivo });
    expect(await recusa(receberUpload(r1, opcoes()))).toMatchObject({ status: 400, corpo: { error: "ARQUIVO_AUSENTE" } });

    const outroNome = new FormData();
    outroNome.set("video", new Blob(["x"]), "a.mp4");
    expect(await recusa(receberUpload(new Request("http://app.local/v1/x", { method: "POST", body: outroNome }), opcoes()))).toMatchObject({
      status: 400,
      corpo: { error: "ARQUIVO_INESPERADO" },
    });

    const dois = new FormData();
    dois.append("arquivo", new Blob(["x"]), "a.mp4");
    dois.append("arquivo", new Blob(["y"]), "b.mp4");
    expect(await recusa(receberUpload(new Request("http://app.local/v1/x", { method: "POST", body: dois }), opcoes()))).toMatchObject({ status: 400 });
    await new Promise((r) => setTimeout(r, 50));
    expect(await temporarios()).toEqual([]);
  });

  it("campo de texto grande demais é 400", async () => {
    const e = await recusa(receberUpload(pedido("x", "a.mp4", { titulo: "t".repeat(10_000) }), opcoes()));
    expect(e).toMatchObject({ status: 400, corpo: { error: "CAMPO_GRANDE_DEMAIS" } });
    await new Promise((r) => setTimeout(r, 50));
    expect(await temporarios()).toEqual([]);
  });

  it("cliente que desiste no meio: 400 e nenhum temporário fica", async () => {
    const borda = "----teste123";
    const inicio = `--${borda}\r\nContent-Disposition: form-data; name="arquivo"; filename="a.mp4"\r\nContent-Type: video/mp4\r\n\r\n` + "x".repeat(200_000);
    let enviado = false;
    const corpo = new ReadableStream<Uint8Array>({
      pull(controle) {
        if (!enviado) {
          enviado = true;
          controle.enqueue(new TextEncoder().encode(inicio));
          return;
        }
        controle.error(new Error("conexão caiu"));
      },
    });
    const req = new Request("http://app.local/v1/x", {
      method: "POST",
      body: corpo,
      headers: { "content-type": `multipart/form-data; boundary=${borda}` },
      // @ts-expect-error duplex é exigido pelo Node para corpo em fluxo
      duplex: "half",
    });
    const e = await recusa(receberUpload(req, opcoes()));
    expect(e).toMatchObject({ status: 400, corpo: { error: "ENVIO_INTERROMPIDO" } });
    await new Promise((r) => setTimeout(r, 100));
    expect(await temporarios()).toEqual([]);
  });

  it("limparTemporarios apaga os abandonados (todos, ou só os velhos)", async () => {
    await receberUpload(pedido("x"), opcoes());
    await receberUpload(pedido("y"), opcoes());
    expect(await limparTemporarios(60_000, raiz)).toBe(0); // recém-criados não são abandono
    expect(await limparTemporarios(0, raiz)).toBe(2);
    expect(await temporarios()).toEqual([]);
  });
});
