/**
 * Public media folders inside `UPLOADS_DIR` (ADR 0021). The root of `UPLOADS_DIR` (images and
 * manuals of the items) is NEVER served by the public route, and `.tmp` is not a folder.
 */
export const PASTAS_PUBLICAS = ['videos', 'modelos', 'apresentacao'] as const;
export type PastaPublica = typeof PASTAS_PUBLICAS[number];

export const ehPastaPublica = (valor: string): valor is PastaPublica =>
  (PASTAS_PUBLICAS as readonly string[]).includes(valor);

/** Extension -> Content-Type: a closed table, nothing else is served. */
export const CONTENT_TYPE_POR_EXTENSAO: Readonly<Record<string, string>> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  glb: 'model/gltf-binary',
  stp: 'model/step',
  step: 'model/step',
};

const EXTENSOES = Object.keys(CONTENT_TYPE_POR_EXTENSAO).join('|');
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * The only file names the route accepts: `uuid.ext` (what the server generates) or
 * `<timestamp>-uuid.ext` (the names the old catalog gave, kept by the load of Stage 8).
 * No dot but the one of the extension, no separator: a name that matches cannot be a path.
 */
const NOME_SEGURO = new RegExp(
  '^(?:\\d{10,15}-)?' + UUID + '\\.(' + EXTENSOES + ')$',
);

/** Public address of a stored file (the front end never builds paths itself, ADR 0021). */
export const urlDeMidia = (pasta: PastaPublica, arquivo: string): string =>
  `/v1/publico/midia/${pasta}/${encodeURIComponent(arquivo)}`;

export const nomeSeguro = (nome: string): boolean => NOME_SEGURO.test(nome);

/** Lowercase extension of a safe name (without the dot), or `null`. */
export function extensaoDe(nome: string): string | null {
  const achado = NOME_SEGURO.exec(nome);
  return achado ? achado[1] : null;
}

/** `null` when the name does not match the safe pattern. */
export function contentTypeDe(nome: string): string | null {
  const extensao = extensaoDe(nome);
  return extensao ? CONTENT_TYPE_POR_EXTENSAO[extensao] : null;
}
