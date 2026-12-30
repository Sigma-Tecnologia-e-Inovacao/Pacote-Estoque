import "server-only";

import { Readable } from "node:stream";
import { descartarTemporario } from "@/lib/server/arquivos/midia";
import { receberUpload } from "@/lib/server/arquivos/upload";
import { depsDeArquivosDeItem } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { type TipoArquivo } from "@/lib/server/auditoria/item";
import { abrirArquivoDoItem, enviarArquivoDeItem, itemOuErro, removerArquivoDoItem } from "@/lib/server/casos-de-uso/arquivos-de-item";
import { MENSAGEM_DE_TIPO_DO_ARQUIVO, disposicaoDoArquivo } from "@/lib/server/dominio/arquivo-de-item";
import { requisicaoInvalida } from "@/lib/server/erros/http";
import { dtoDeItem } from "@/lib/server/http/dtos-item";
import { queryComoObjeto, validarId } from "@/lib/server/validacao/validar";

/**
 * Os Route Handlers da imagem e do manual do item, montados uma vez só (os dois tinham o mesmo controller na
 * develop) e reexportados por `app/v1/itens/[id]/imagem|manual/route.ts`. Ler exige estar logado; enviar e remover exigem
 * Editor. O item é conferido ANTES de o corpo ser lido.
 */

type Contexto = { params: Promise<{ id: string }> };

/** Resposta com o arquivo em streaming, no modo pedido (abrir no navegador ou baixar). */
function arquivoComoResposta(arquivo: Awaited<ReturnType<typeof abrirArquivoDoItem>>, modo: "inline" | "attachment"): Response {
  const corpo = Readable.toWeb(arquivo.abrir()) as ReadableStream<Uint8Array>;
  return new Response(corpo, {
    headers: {
      "Content-Type": arquivo.tipo,
      "Content-Length": String(arquivo.tamanho),
      "Content-Disposition": disposicaoDoArquivo(modo, arquivo.nome),
      "X-Content-Type-Options": "nosniff",
      // Privado: o arquivo do item é para quem está logado. O cliente troca `?v=` quando a imagem muda.
      "Cache-Control": "private, max-age=3600",
    },
  });
}

export function rotasDeArquivoDeItem(tipo: TipoArquivo) {
  const GET = rota<Contexto>({}, async ({ req, contexto }) => {
    const id = validarId((await contexto.params).id);
    const arquivo = await abrirArquivoDoItem(depsDeArquivosDeItem(), id, tipo);
    const baixar = tipo === "manual" && queryComoObjeto(req.url).baixar === "true";
    return arquivoComoResposta(arquivo, baixar ? "attachment" : "inline");
  });

  const POST = rota<Contexto>({}, async ({ req, contexto }) => {
    const id = validarId((await contexto.params).id);
    const deps = depsDeArquivosDeItem();
    await itemOuErro(deps, id); // 404 antes de aceitar o corpo
    const upload = await receberUpload(req, { limiteBytes: deps.limites[tipo], mensagemDeTipo: MENSAGEM_DE_TIPO_DO_ARQUIVO[tipo] });
    if (Object.keys(upload.campos).length > 0) {
      await descartarTemporario(upload.caminho);
      throw requisicaoInvalida({ error: "CAMPO_INESPERADO", message: "Envie só o arquivo, no campo \"arquivo\"." });
    }
    const item = await enviarArquivoDeItem(deps, id, tipo, { caminho: upload.caminho, tamanho: upload.tamanho, nomeOriginal: upload.nomeOriginal });
    return Response.json(dtoDeItem(item));
  });

  const DELETE = rota<Contexto>({}, async ({ contexto }) => {
    const id = validarId((await contexto.params).id);
    return Response.json(dtoDeItem(await removerArquivoDoItem(depsDeArquivosDeItem(), id, tipo)));
  });

  return { GET, POST, DELETE };
}
