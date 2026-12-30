import { randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import { type NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { type TipoArquivo, eventoDeArquivoEnviado, eventoDeArquivoRemovido } from "@/lib/server/auditoria/item";
import {
  BYTES_PARA_DETECTAR_FORMATO,
  MENSAGEM_DE_TIPO_DO_ARQUIVO,
  TIPOS_POR_ARQUIVO,
  detectarFormato,
  tipoPorExtensao,
} from "@/lib/server/dominio/arquivo-de-item";
import { nomeParaExibir } from "@/lib/server/dominio/midia/nomes";
import { ErroHttp, naoEncontrado, requisicaoInvalida } from "@/lib/server/erros/http";
import type { Item } from "@/lib/server/dominio/item";
import type { RepositorioDeItens } from "@/lib/server/repositorios/itens";

/**
 * Imagem e manual (PDF) do item: validação pelo conteúdo, guarda, troca e remoção (porte de `item-arquivos.service`
 * da mesclagem). O arquivo já está em `.tmp/` (recebido em streaming); aqui se decide se ele é aceito.
 */

export interface ArmazenamentoDeArquivosDeItem {
  lerInicio(temporario: string, bytes: number): Promise<Buffer>;
  /** Move o temporário para a raiz de UPLOADS_DIR com o nome gerado pelo servidor. */
  guardar(temporario: string, nome: string): Promise<void>;
  descartarTemporario(temporario: string): Promise<void>;
  remover(nome: string): Promise<void>;
  abrir(nome: string): Readable;
  info(nome: string): Promise<{ tamanho: number; modificadoEm: Date } | null>;
}

export interface DepsDeArquivosDeItem {
  itens: Pick<RepositorioDeItens, "buscarPorId" | "definirArquivo">;
  registrar: (evento: NovoEventoAuditoria | null) => Promise<void>;
  armazenamento: ArmazenamentoDeArquivosDeItem;
  /** Maior tamanho por tipo, em bytes (MAX_IMAGEM_MB, MAX_MANUAL_MB). */
  limites: Record<TipoArquivo, number>;
}

export interface UploadDeItem {
  caminho: string;
  tamanho: number;
  nomeOriginal: string;
}

const itemNaoEncontrado = (id: number) => naoEncontrado({ error: "ITEM_NAO_ENCONTRADO", message: `Item "${id}" não encontrado.` });

export async function itemOuErro(deps: DepsDeArquivosDeItem, id: number): Promise<Item> {
  const item = await deps.itens.buscarPorId(id);
  if (!item) throw itemNaoEncontrado(id);
  return item;
}

/** Guarda a imagem ou o manual do item, trocando o anterior. O temporário sai de `.tmp/` em qualquer desfecho. */
export async function enviarArquivoDeItem(deps: DepsDeArquivosDeItem, id: number, tipo: TipoArquivo, upload: UploadDeItem): Promise<Item> {
  const { armazenamento } = deps;
  try {
    if (upload.tamanho <= 0) throw requisicaoInvalida({ error: "ARQUIVO_AUSENTE", message: "O arquivo enviado está vazio." });
    const limite = deps.limites[tipo];
    if (upload.tamanho > limite) {
      throw new ErroHttp(413, { error: "ARQUIVO_GRANDE", message: `O arquivo passa do limite de ${Math.round(limite / 1024 / 1024)} MB.` });
    }
    const formato = detectarFormato(await armazenamento.lerInicio(upload.caminho, BYTES_PARA_DETECTAR_FORMATO));
    if (!formato || !TIPOS_POR_ARQUIVO[tipo].includes(formato.tipo)) {
      throw new ErroHttp(415, { error: "TIPO_NAO_PERMITIDO", message: MENSAGEM_DE_TIPO_DO_ARQUIVO[tipo] });
    }
    await itemOuErro(deps, id);

    const guardado = `${randomUUID()}.${formato.extensao}`;
    await armazenamento.guardar(upload.caminho, guardado);

    let anterior: string | null | undefined;
    try {
      anterior = await deps.itens.definirArquivo(id, tipo, {
        arquivo: guardado,
        nome: nomeParaExibir(upload.nomeOriginal, tipo === "imagem" ? "imagem" : "manual.pdf"),
        tamanho: upload.tamanho,
      });
      if (anterior === undefined) throw itemNaoEncontrado(id);
    } catch (erro) {
      // Nada fica no disco se o banco recusou.
      await armazenamento.remover(guardado).catch(() => undefined);
      throw erro;
    }
    // O arquivo antigo só sai depois de o novo estar gravado (um erro no banco nunca apaga o que estava em uso).
    if (anterior) await armazenamento.remover(anterior).catch(() => undefined);

    const item = await itemOuErro(deps, id);
    await deps.registrar(eventoDeArquivoEnviado(item, tipo, tipo === "imagem" ? item.imagemNome : item.manualNome, !!anterior));
    return item;
  } finally {
    await armazenamento.descartarTemporario(upload.caminho);
  }
}

export async function removerArquivoDoItem(deps: DepsDeArquivosDeItem, id: number, tipo: TipoArquivo): Promise<Item> {
  await itemOuErro(deps, id);
  const anterior = await deps.itens.definirArquivo(id, tipo, null);
  if (anterior === undefined) throw itemNaoEncontrado(id);
  if (anterior) await deps.armazenamento.remover(anterior).catch(() => undefined);
  const item = await itemOuErro(deps, id);
  // Remover o que não havia não muda nada, então não há o que registrar.
  if (anterior) await deps.registrar(eventoDeArquivoRemovido(item, tipo));
  return item;
}

export interface ArquivoDeItemParaEnviar {
  tipo: string;
  nome: string;
  tamanho: number;
  atualizadoEm: Date | null;
  abrir: () => Readable;
}

/** Abre a imagem ou o manual do item para servir (o item e o arquivo existem, senão 404). */
export async function abrirArquivoDoItem(deps: DepsDeArquivosDeItem, id: number, tipo: TipoArquivo): Promise<ArquivoDeItemParaEnviar> {
  const item = await itemOuErro(deps, id);
  const guardado = tipo === "imagem" ? item.imagemArquivo : item.manualArquivo;
  const info = guardado ? await deps.armazenamento.info(guardado) : null;
  if (!guardado || !info) {
    throw naoEncontrado(tipo === "imagem" ? "Este item não tem imagem." : "Este item não tem manual.");
  }
  return {
    tipo: tipoPorExtensao(guardado),
    nome: (tipo === "imagem" ? item.imagemNome : item.manualNome) ?? guardado,
    tamanho: info.tamanho,
    atualizadoEm: tipo === "imagem" ? item.imagemAtualizadaEm : item.manualAtualizadoEm,
    abrir: () => deps.armazenamento.abrir(guardado),
  };
}
