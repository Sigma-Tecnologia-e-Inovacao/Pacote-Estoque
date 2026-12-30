import { env } from '../config/env';
import type { ItemResponseDto } from './generated';

/**
 * Where the files of an item are served. They are plain GETs of the API: the
 * browser sends the session cookie by itself, so an `<img src>` or a link
 * works. The `v` parameter changes when the image is replaced, so the browser
 * never shows the old one from its cache.
 */
const base = (id: number) => `${env.apiUrl}/v1/itens/${id}`;

export function urlImagem(
  item: Pick<ItemResponseDto, 'id' | 'imagemAtualizadaEm'>,
): string {
  const versao = item.imagemAtualizadaEm
    ? new Date(item.imagemAtualizadaEm).getTime()
    : 0;
  return `${base(item.id)}/imagem?v=${versao}`;
}

export function urlManual(id: number, baixar = false): string {
  return `${base(id)}/manual${baixar ? '?baixar=true' : ''}`;
}

export const LIMITE_IMAGEM_MB = 5;
export const LIMITE_MANUAL_MB = 20;
const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'];

/** Checks a chosen file before sending it (the server checks again, by content). */
export function validarImagem(arquivo: File): string | null {
  if (!TIPOS_IMAGEM.includes(arquivo.type)) {
    return 'Formato não aceito. Envie uma imagem JPG, PNG ou WebP.';
  }
  if (arquivo.size > LIMITE_IMAGEM_MB * 1024 * 1024) {
    return `A imagem passa do limite de ${LIMITE_IMAGEM_MB} MB.`;
  }
  return null;
}

export function validarManual(arquivo: File): string | null {
  if (arquivo.type !== 'application/pdf') {
    return 'Formato não aceito. Envie um arquivo PDF.';
  }
  if (arquivo.size > LIMITE_MANUAL_MB * 1024 * 1024) {
    return `O manual passa do limite de ${LIMITE_MANUAL_MB} MB.`;
  }
  return null;
}
