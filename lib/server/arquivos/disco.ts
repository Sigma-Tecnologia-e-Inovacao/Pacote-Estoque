import "server-only";

import { createReadStream } from "node:fs";
import { stat, unlink } from "node:fs/promises";
import type { Readable } from "node:stream";
import { join } from "node:path";
import { moverTemporario, removerMidia } from "@/lib/server/arquivos/midia";
import { obterConfig } from "@/lib/server/config";
import { ehPastaPublica, nomeSeguro } from "@/lib/server/dominio/midia/pastas";

/**
 * Arquivos de item (imagem e manual) em disco, sob UPLOADS_DIR (o volume `uploads` do chart). Aqui
 * só a remoção, que a exclusão de item precisa; o envio e a leitura em streaming vêm na etapa 5.1.
 * Os nomes são os que o SERVIDOR escolhe (uuid + extensão): qualquer outro é recusado, o que fecha
 * a porta para `../` e caminhos absolutos.
 */

/** uuid v4 + uma das extensões que o próprio servidor escolhe. */
export const NOME_SEGURO_DE_ARQUIVO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/;

export function caminhoDoArquivoDeItem(nome: string, pasta: string = obterConfig().uploadsDir): string {
  if (!NOME_SEGURO_DE_ARQUIVO.test(nome)) throw new Error("Nome de arquivo inválido.");
  return join(pasta, nome);
}

/** Remove um arquivo de item. Já não existir não é erro. */
export async function removerArquivoDeItem(nome: string): Promise<void> {
  try {
    await unlink(caminhoDoArquivoDeItem(nome));
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "ENOENT") return;
    throw erro;
  }
}

/** Remove um arquivo de mídia de `UPLOADS_DIR/<pasta>`. Pasta ou nome fora do padrão é ignorado; já não existir não é erro. */
export async function removerArquivoDeMidia(pasta: string, nome: string): Promise<void> {
  if (!ehPastaPublica(pasta) || !nomeSeguro(nome)) return;
  await removerMidia(pasta, nome);
}

/** Guarda um temporário (já validado) como arquivo de item, na raiz de UPLOADS_DIR, com o nome gerado pelo servidor. */
export async function guardarArquivoDeItem(temporario: string, nome: string): Promise<void> {
  await moverTemporario(temporario, caminhoDoArquivoDeItem(nome));
}

/** Abre um arquivo de item para leitura em streaming. */
export function abrirArquivoDeItem(nome: string): Readable {
  return createReadStream(caminhoDoArquivoDeItem(nome));
}

/** Tamanho e data de um arquivo de item, ou `null` se não existir. */
export async function infoDoArquivoDeItem(nome: string): Promise<{ tamanho: number; modificadoEm: Date } | null> {
  try {
    const s = await stat(caminhoDoArquivoDeItem(nome));
    return s.isFile() ? { tamanho: s.size, modificadoEm: s.mtime } : null;
  } catch {
    return null;
  }
}
