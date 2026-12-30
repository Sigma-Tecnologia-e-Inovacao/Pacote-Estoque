import "server-only";

import busboy from "busboy";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { prepararTemporarios } from "@/lib/server/arquivos/midia";
import { extensaoDoNomeOriginal } from "@/lib/server/dominio/midia/upload";
import { ErroHttp, requisicaoInvalida } from "@/lib/server/erros/http";
import { recusarCorpoComprimido } from "@/lib/server/http/corpo";

/**
 * lib/server/arquivos/upload.ts
 * ÚNICO ponto que lê o corpo multipart de um upload (o lint barra `request.body` e `formData()` fora de
 * lib/server/arquivos e corpo.ts). Recebe o arquivo em STREAMING direto para `.tmp/` no disco: um vídeo de 800 MB
 * nunca fica na memória. Quem chama (a rota) já passou pela sessão e pelo perfil: `rota()` autentica ANTES de a
 * rota tocar no corpo, então só um Editor ou Admin logado faz o servidor ler bytes (a armadilha do catálogo antigo,
 * um middleware que copiava o corpo para a memória antes de autenticar, não existe aqui).
 *
 * Garante: multipart obrigatório (415); `Content-Encoding` recusado (415, nunca descomprime); Content-Length acima do
 * limite recusado antes de ler (413); extensão conferida ANTES do primeiro byte gravado (415); limite de tamanho
 * imposto durante a gravação (413, com o parcial apagado); um arquivo só, no campo `arquivo`; campos de texto
 * pequenos e em número limitado; nome gravado gerado pelo servidor (o nome do cliente nunca toca o disco);
 * temporário apagado em qualquer erro, inclusive se o cliente desistir no meio.
 * O CONTEÚDO (assinatura) é conferido depois, por `registrarMidia`/imagem/manual.
 */

export interface UploadRecebido {
  /** Caminho do temporário em `.tmp/` (o chamador o promove ou descarta). */
  caminho: string;
  tamanho: number;
  /** Nome que o cliente mandou (só para exibir e para a extensão; nunca vira caminho). */
  nomeOriginal: string;
  /** Campos de texto do formulário (titulo, principal, ordem...), todos como texto. */
  campos: Record<string, string>;
}

export interface OpcoesDoUpload {
  /** Maior tamanho do arquivo, em bytes. */
  limiteBytes: number;
  /** Extensões aceitas (minúsculas, sem ponto), conferidas no nome do cliente antes de gravar. Sem lista, só o conteúdo decide. */
  extensoes?: readonly string[];
  /** Mensagem do 415 de extensão. */
  mensagemDeTipo?: string;
  /** Raiz de UPLOADS_DIR (padrão: a da configuração). */
  raiz?: string;
}

/** Folga para o multipart (fronteiras e campos de texto) ao comparar com o Content-Length. */
const FOLGA_DO_MULTIPART = 64 * 1024;
const MAXIMO_DE_CAMPOS = 10;
const MAXIMO_DO_CAMPO_BYTES = 4 * 1024;

const erro413 = (limiteBytes: number) =>
  new ErroHttp(413, { error: "ARQUIVO_GRANDE", message: `O arquivo passa do limite de ${Math.round(limiteBytes / 1024 / 1024)} MB.` });

export async function receberUpload(req: Request, opcoes: OpcoesDoUpload): Promise<UploadRecebido> {
  recusarCorpoComprimido(req, "Corpo comprimido (Content-Encoding) não é aceito. Envie o arquivo sem compressão.");

  const tipo = req.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(tipo)) {
    throw new ErroHttp(415, { error: "TIPO_NAO_ACEITO", message: "Envie o arquivo como multipart/form-data, no campo \"arquivo\"." });
  }
  const declarado = Number(req.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > opcoes.limiteBytes + FOLGA_DO_MULTIPART) {
    await req.body?.cancel().catch(() => undefined);
    throw erro413(opcoes.limiteBytes);
  }
  if (!req.body) throw requisicaoInvalida({ error: "ARQUIVO_AUSENTE", message: "Nenhum arquivo foi enviado." });

  const pasta = await prepararTemporarios(opcoes.raiz);
  const caminho = join(pasta, `${randomUUID()}.upload`);
  const entrada = Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0]);

  return new Promise<UploadRecebido>((resolver, rejeitar) => {
    const campos: Record<string, string> = {};
    let nomeOriginal: string | null = null;
    let gravando: ReturnType<typeof createWriteStream> | null = null;
    let tamanho = 0;
    let terminou = false;
    let arquivoCompleto = false;
    let pendentes = 0;
    let fimDoCorpo = false;
    let corpoLido = false;

    const falhar = (motivo: Error) => {
      if (terminou) return;
      terminou = true;
      entrada.unpipe();
      entrada.destroy();
      const fechar = () => void unlink(caminho).catch(() => undefined);
      if (gravando && !gravando.closed) gravando.once("close", fechar).destroy();
      else fechar();
      rejeitar(motivo);
    };
    const concluir = () => {
      if (terminou || pendentes > 0 || !fimDoCorpo) return;
      if (nomeOriginal === null || !arquivoCompleto) {
        falhar(requisicaoInvalida({ error: "ARQUIVO_AUSENTE", message: "Nenhum arquivo foi enviado." }));
        return;
      }
      terminou = true;
      resolver({ caminho, tamanho, nomeOriginal, campos });
    };

    let leitor: busboy.Busboy;
    try {
      leitor = busboy({
        headers: { "content-type": tipo },
        defParamCharset: "utf8",
        limits: { files: 1, fileSize: opcoes.limiteBytes, fields: MAXIMO_DE_CAMPOS, fieldSize: MAXIMO_DO_CAMPO_BYTES, parts: MAXIMO_DE_CAMPOS + 1 },
      });
    } catch {
      falhar(requisicaoInvalida({ error: "MULTIPART_INVALIDO", message: "O corpo multipart está malformado." }));
      return;
    }

    leitor.on("field", (nome, valor, info) => {
      if (info.valueTruncated) return falhar(requisicaoInvalida({ error: "CAMPO_GRANDE_DEMAIS", message: `O campo "${nome}" é grande demais.` }));
      campos[nome] = valor;
    });

    leitor.on("file", (campo, arquivo, info) => {
      if (campo !== "arquivo" || nomeOriginal !== null) {
        arquivo.resume();
        return falhar(requisicaoInvalida({ error: "ARQUIVO_INESPERADO", message: "Envie um único arquivo, no campo \"arquivo\"." }));
      }
      const nome = info.filename ?? "";
      if (opcoes.extensoes && !opcoes.extensoes.includes(extensaoDoNomeOriginal(nome))) {
        arquivo.resume();
        return falhar(
          new ErroHttp(415, {
            error: "TIPO_NAO_PERMITIDO",
            message: `${opcoes.mensagemDeTipo} (extensões aceitas: ${opcoes.extensoes.map((e) => `.${e}`).join(", ")}).`,
          }),
        );
      }
      nomeOriginal = nome;
      gravando = createWriteStream(caminho, { flags: "wx" });
      pendentes += 1;
      gravando.on("error", (e) => falhar(e));
      gravando.on("finish", () => {
        pendentes -= 1;
        concluir();
      });
      arquivo.on("data", (bloco: Buffer) => {
        tamanho += bloco.length;
      });
      // O limite estoura aqui: o busboy marca o arquivo como truncado e para de entregar bytes.
      arquivo.on("limit", () => falhar(erro413(opcoes.limiteBytes)));
      arquivo.on("end", () => {
        arquivoCompleto = !arquivo.truncated;
      });
      arquivo.pipe(gravando);
    });

    leitor.on("filesLimit", () => falhar(requisicaoInvalida({ error: "ARQUIVO_INESPERADO", message: "Envie um único arquivo." })));
    leitor.on("partsLimit", () => falhar(requisicaoInvalida({ error: "MULTIPART_INVALIDO", message: "Partes demais no formulário." })));
    leitor.on("fieldsLimit", () => falhar(requisicaoInvalida({ error: "MULTIPART_INVALIDO", message: "Campos demais no formulário." })));
    leitor.on("error", () => falhar(requisicaoInvalida({ error: "MULTIPART_INVALIDO", message: "O corpo multipart está malformado." })));
    leitor.on("close", () => {
      fimDoCorpo = true;
      concluir();
    });

    // Cliente que desiste no meio: o corpo é interrompido e o parcial vai embora.
    entrada.on("error", () => falhar(requisicaoInvalida({ error: "ENVIO_INTERROMPIDO", message: "O envio foi interrompido." })));
    entrada.on("end", () => {
      corpoLido = true;
    });
    entrada.on("close", () => {
      if (!terminou && !corpoLido) falhar(requisicaoInvalida({ error: "ENVIO_INTERROMPIDO", message: "O envio foi interrompido." }));
    });
    entrada.pipe(leitor);
  });
}
