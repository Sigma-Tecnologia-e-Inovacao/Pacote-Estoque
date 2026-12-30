import { PastaPublica } from './pastas';

/** What an upload endpoint accepts. */
export type TipoDeUpload = 'VIDEO' | 'MODELO3D' | 'APRESENTACAO';

export interface FormatoDeUpload {
  extensao: string;
  pasta: PastaPublica;
  /** `true` for a GLB: it goes through the Draco optimization. */
  glb: boolean;
}

export type RecusaDeUpload = 'VAZIO' | 'EXTENSAO' | 'ASSINATURA' | 'GRANDE';

export type ResultadoDaValidacao =
  | { ok: true; formato: FormatoDeUpload }
  | { ok: false; motivo: RecusaDeUpload };

/** Extensions each kind of upload takes (checked on the CLIENT name, lowercase). */
export const EXTENSOES_POR_TIPO: Readonly<Record<TipoDeUpload, string[]>> = {
  VIDEO: ['mp4', 'webm'],
  MODELO3D: ['stp', 'step', 'glb'],
  /** Presentation material: a video or a PDF (the browser does not open .pptx). */
  APRESENTACAO: ['mp4', 'webm', 'pdf'],
};

/** How many bytes of the start of the file the signature checks need. */
export const BYTES_DE_ASSINATURA = 1024;

/** Lowercase extension of a client file name (no path), or `''`. */
export function extensaoDoNomeOriginal(nome: string): string {
  const semCaminho = nome.split(/[\/]/).pop() ?? '';
  const ponto = semCaminho.lastIndexOf('.');
  return ponto < 0 ? '' : semCaminho.slice(ponto + 1).toLowerCase();
}

const EBML = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

/** MP4: the `ftyp` box starts at byte 4. */
export const parecMp4 = (inicio: Buffer): boolean =>
  inicio.length >= 12 && inicio.subarray(4, 8).toString('latin1') === 'ftyp';

/** WebM (Matroska/EBML). */
export const parecWebm = (inicio: Buffer): boolean =>
  inicio.length >= 4 && inicio.subarray(0, 4).equals(EBML);

/** GLB: magic `glTF`. */
export const parecGlb = (inicio: Buffer): boolean =>
  inicio.length >= 12 && inicio.subarray(0, 4).toString('latin1') === 'glTF';

/** STEP (ISO 10303-21): the file starts with `ISO-10303-21;` (a BOM or blank space may precede it). */
export const parecStep = (inicio: Buffer): boolean =>
  inicio
    .toString('latin1')
    .replace(/^ï»¿/, '')
    .trimStart()
    .toUpperCase()
    .startsWith('ISO-10303-21');

/** PDF: `%PDF-` within the first KB (some producers put a few bytes before it). */
export const parecPdf = (inicio: Buffer): boolean =>
  inicio.subarray(0, 1024).toString('latin1').includes('%PDF-');

const ASSINATURA: Record<string, (inicio: Buffer) => boolean> = {
  mp4: parecMp4,
  webm: parecWebm,
  glb: parecGlb,
  pdf: parecPdf,
  stp: parecStep,
  step: parecStep,
};

const PASTA_POR_TIPO: Record<TipoDeUpload, PastaPublica> = {
  VIDEO: 'videos',
  MODELO3D: 'modelos',
  APRESENTACAO: 'apresentacao',
};

/**
 * Decides whether an uploaded temporary file is accepted: the extension of the client name must
 * be one of the kind (it is the ONLY thing a browser reliably sends for STEP), the size must be
 * within `limite`, and the first bytes must match the extension (ADR 0021: better than extension
 * only). The extension of the stored file always comes from here, never from the client.
 */
export function validarUpload(
  tipo: TipoDeUpload,
  nomeOriginal: string,
  tamanho: number,
  inicio: Buffer,
  limite: number,
): ResultadoDaValidacao {
  const extensao = extensaoDoNomeOriginal(nomeOriginal);
  if (!EXTENSOES_POR_TIPO[tipo].includes(extensao)) {
    return { ok: false, motivo: 'EXTENSAO' };
  }
  if (tamanho <= 0) return { ok: false, motivo: 'VAZIO' };
  if (tamanho > limite) return { ok: false, motivo: 'GRANDE' };
  if (!ASSINATURA[extensao](inicio)) {
    return { ok: false, motivo: 'ASSINATURA' };
  }
  return {
    ok: true,
    formato: {
      extensao,
      pasta: PASTA_POR_TIPO[tipo],
      glb: extensao === 'glb',
    },
  };
}
