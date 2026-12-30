import "server-only";

import { createReadStream } from "node:fs";
import { copyFile, mkdir, open, readdir, rename, stat, unlink } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { obterConfig } from "@/lib/server/config";
import { ehPastaPublica, nomeSeguro, type PastaPublica } from "@/lib/server/dominio/midia/pastas";

/**
 * Mídia pública em disco, sob UPLOADS_DIR (o volume `uploads` do chart; ADR 0021 da mesclagem). Duas camadas
 * contra path traversal: a pasta é uma lista fechada e o nome tem de casar com o padrão seguro; depois, o caminho
 * resolvido tem de ficar dentro da pasta pedida. A raiz de UPLOADS_DIR (imagem e manual dos itens) nunca é servida
 * por aqui. Os uploads em andamento ficam em `.tmp/`, no mesmo sistema de arquivos para o `rename` ser atômico.
 * Toda função aceita a raiz como último argumento (padrão: UPLOADS_DIR), o que deixa os testes usarem uma pasta temporária.
 */

const raizPadrao = (): string => obterConfig().uploadsDir;

export const pastaTemporaria = (raiz: string = raizPadrao()): string => join(raiz, ".tmp");

/** Um temporário mais velho que isto é upload abandonado (o cliente sumiu no meio da transferência). */
export const IDADE_DE_ABANDONO_MS = 6 * 60 * 60 * 1000;

function caminhoFinal(pasta: PastaPublica, nome: string, raiz: string): string {
  if (!ehPastaPublica(pasta) || !nomeSeguro(nome)) throw new Error("Pasta ou nome de arquivo inválido.");
  const base = resolve(raiz, pasta);
  const caminho = resolve(base, nome);
  if (!caminho.startsWith(base + sep)) throw new Error("Caminho fora da pasta de mídia.");
  return caminho;
}

/** O temporário só vale dentro de `.tmp/` (o caminho vem de quem chama, que o gerou, mas a regra é barata). */
function caminhoTemporario(temporario: string, raiz: string): string {
  const base = resolve(pastaTemporaria(raiz));
  const caminho = resolve(temporario);
  if (!caminho.startsWith(base + sep)) throw new Error("Arquivo temporário fora de .tmp/.");
  return caminho;
}

/**
 * Apaga os arquivos de `.tmp/` com mais de `idadeMinimaMs` (0 = todos) e devolve quantos. Roda na subida (nada
 * está em andamento: instância única) e antes de cada upload (os abandonados), para uma conexão que caiu no meio
 * de 800 MB não deixar lixo para sempre.
 */
export async function limparTemporarios(idadeMinimaMs: number, raiz: string = raizPadrao()): Promise<number> {
  const pasta = pastaTemporaria(raiz);
  let nomes: string[];
  try {
    nomes = await readdir(pasta);
  } catch {
    return 0;
  }
  let removidos = 0;
  for (const nome of nomes) {
    const caminho = join(pasta, nome);
    try {
      const s = await stat(caminho);
      if (s.isFile() && (idadeMinimaMs <= 0 || Date.now() - s.mtimeMs >= idadeMinimaMs)) {
        await unlink(caminho);
        removidos += 1;
      }
    } catch {
      // Sumiu enquanto isso (outra requisição terminou com ele).
    }
  }
  return removidos;
}

/** Garante `.tmp/` e apaga os temporários abandonados; devolve a pasta. */
export async function prepararTemporarios(raiz: string = raizPadrao()): Promise<string> {
  const pasta = pastaTemporaria(raiz);
  await mkdir(pasta, { recursive: true });
  void limparTemporarios(IDADE_DE_ABANDONO_MS, raiz);
  return pasta;
}

export async function lerInicio(temporario: string, bytes: number, raiz: string = raizPadrao()): Promise<Buffer> {
  const arquivo = await open(caminhoTemporario(temporario, raiz), "r");
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await arquivo.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await arquivo.close();
  }
}

/**
 * Move um temporário de `.tmp/` para `destino` (um caminho que QUEM CHAMA já validou), com `rename` e, se os sistemas de
 * arquivos forem diferentes, cópia mais remoção. Cria a pasta do destino.
 */
export async function moverTemporario(temporario: string, destino: string, raiz: string = raizPadrao()): Promise<void> {
  const origem = caminhoTemporario(temporario, raiz);
  await mkdir(dirname(destino), { recursive: true });
  try {
    await rename(origem, destino);
  } catch (erro) {
    // Sistemas de arquivos diferentes (um mount dentro do volume): copia e apaga o original.
    if ((erro as NodeJS.ErrnoException).code !== "EXDEV") throw erro;
    await copyFile(origem, destino);
    await unlink(origem);
  }
}

/** Move o temporário para a pasta final com o nome gerado pelo servidor. */
export async function promover(temporario: string, pasta: PastaPublica, nome: string, raiz: string = raizPadrao()): Promise<void> {
  await moverTemporario(temporario, caminhoFinal(pasta, nome, raiz), raiz);
}

export async function descartarTemporario(temporario: string, raiz: string = raizPadrao()): Promise<void> {
  try {
    await unlink(caminhoTemporario(temporario, raiz));
  } catch {
    // Já saiu (promovido, ou nunca escrito): nada a fazer.
  }
}

export interface InfoDoArquivo {
  tamanho: number;
  modificadoEm: Date;
}

export async function infoDeMidia(pasta: PastaPublica, nome: string, raiz: string = raizPadrao()): Promise<InfoDoArquivo | null> {
  try {
    const s = await stat(caminhoFinal(pasta, nome, raiz));
    return s.isFile() ? { tamanho: s.size, modificadoEm: s.mtime } : null;
  } catch {
    return null;
  }
}

/** Abre para leitura em streaming (nada é lido inteiro para a memória); `intervalo` é inclusivo nas duas pontas. */
export function abrirMidia(pasta: PastaPublica, nome: string, intervalo?: { inicio: number; fim: number }, raiz: string = raizPadrao()): Readable {
  return createReadStream(caminhoFinal(pasta, nome, raiz), intervalo ? { start: intervalo.inicio, end: intervalo.fim } : undefined);
}

/** Remove um arquivo de mídia. Já não existir não é erro. */
export async function removerMidia(pasta: PastaPublica, nome: string, raiz: string = raizPadrao()): Promise<void> {
  try {
    await unlink(caminhoFinal(pasta, nome, raiz));
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code !== "ENOENT") throw erro;
  }
}
