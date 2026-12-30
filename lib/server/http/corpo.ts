import { obterConfig } from "@/lib/server/config";
import { ErroHttp, requisicaoInvalida } from "@/lib/server/erros/http";

/**
 * lib/server/http/corpo.ts
 * ÚNICO ponto que lê o corpo de uma requisição JSON (porte de `common/http/corpo-json.ts` da
 * develop). Nenhum Route Handler pode chamar `request.json()`/`text()` direto: o lint e um teste
 * barram. Garante:
 *
 *  - limite de tamanho (padrão 2 MB, CORPO_JSON_LIMITE_MB): lê em streaming e aborta com 413
 *    assim que passar, sem carregar o excesso na memória; Content-Length maior já é 413 de cara;
 *  - corpo comprimido (`Content-Encoding` gzip, deflate, br...) é RECUSADO com 415 e nunca
 *    descomprimido. Nenhum cliente da API comprime o que envia, e a descompressão rodaria antes da
 *    checagem de login (com Brotli, chega ao decodificador da CVE-2026-111497). Nenhuma biblioteca
 *    de descompressão é usada aqui;
 *  - só `application/json` (415 nos outros tipos) e JSON malformado dá 400.
 */

export interface OpcoesDoCorpo {
  /** Limite em bytes. Sem valor, o da configuração (CORPO_JSON_LIMITE_MB, padrão 2 MB). */
  limiteBytes?: number;
  /** Corpo vazio é aceito e vira `undefined` (rotas sem corpo, como o logout). */
  permitirVazio?: boolean;
}

const MENSAGEM_413 = "O corpo da requisição passa do limite aceito.";

function excedeu(): ErroHttp {
  return new ErroHttp(413, { error: "CORPO_GRANDE_DEMAIS", message: MENSAGEM_413 });
}

/** Lê os bytes do corpo até o limite; passou dele, cancela a leitura e lança 413. */
export async function lerBytesComLimite(req: Request, limiteBytes: number): Promise<Uint8Array> {
  const declarado = Number(req.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > limiteBytes) {
    await req.body?.cancel().catch(() => undefined);
    throw excedeu();
  }
  if (!req.body) return new Uint8Array(0);

  const leitor = req.body.getReader();
  const pedacos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limiteBytes) {
      await leitor.cancel().catch(() => undefined);
      throw excedeu();
    }
    pedacos.push(value);
  }
  const bytes = new Uint8Array(total);
  let posicao = 0;
  for (const pedaco of pedacos) {
    bytes.set(pedaco, posicao);
    posicao += pedaco.byteLength;
  }
  return bytes;
}

/** Recusa (415) qualquer `Content-Encoding` diferente de ausente ou `identity`. */
export function recusarCorpoComprimido(req: Request, mensagem = "Corpo comprimido (Content-Encoding) não é aceito. Envie o JSON sem compressão."): void {
  const codificacao = (req.headers.get("content-encoding") ?? "").trim().toLowerCase();
  if (codificacao !== "" && codificacao !== "identity") {
    throw new ErroHttp(415, {
      error: "CORPO_COMPRIMIDO_NAO_ACEITO",
      message: mensagem,
    });
  }
}

/** O corpo JSON da requisição, já validado quanto a tamanho, codificação e tipo. */
export async function lerCorpoJson(req: Request, opcoes: OpcoesDoCorpo = {}): Promise<unknown> {
  recusarCorpoComprimido(req);

  const tipo = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const bytes = await lerBytesComLimite(req, opcoes.limiteBytes ?? obterConfig().corpoJsonLimiteBytes);

  if (bytes.byteLength === 0) {
    if (opcoes.permitirVazio) return undefined;
    throw requisicaoInvalida({ error: "CORPO_AUSENTE", message: "O corpo da requisição é obrigatório." });
  }
  if (tipo !== "application/json") {
    throw new ErroHttp(415, {
      error: "TIPO_NAO_ACEITO",
      message: "O corpo deve ser enviado como application/json.",
    });
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw requisicaoInvalida({ error: "JSON_INVALIDO", message: "O corpo da requisição não é um JSON válido." });
  }
}
