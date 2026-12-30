import { gerarCsv } from './csv';
import type { ColunaExport, FormatoExport } from './tipos';
import { gerarXlsx } from './xlsx';

export type {
  ColunaExport,
  FormatoExport,
  TipoColuna,
  ValorCelula,
} from './tipos';
export { gerarCsv } from './csv';
export { gerarXlsx } from './xlsx';

const TIPO_MIME: Record<FormatoExport, string> = {
  csv: 'text/csv;charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const dois = (n: number) => String(n).padStart(2, '0');

/** "itens-2026-10-15.csv": the name of the file, with the day of the export. */
export function nomeDoArquivo(base: string, formato: FormatoExport): string {
  const hoje = new Date();
  return `${base}-${hoje.getFullYear()}-${dois(hoje.getMonth() + 1)}-${dois(
    hoje.getDate(),
  )}.${formato}`;
}

/** Builds the file of a list in the chosen format. */
export function montarArquivo<T>(
  formato: FormatoExport,
  colunas: readonly ColunaExport<T>[],
  linhas: readonly T[],
  nomePlanilha?: string,
): Blob {
  const conteudo =
    formato === 'csv'
      ? gerarCsv(colunas, linhas)
      : gerarXlsx(colunas, linhas, nomePlanilha);
  return new Blob([conteudo as BlobPart], { type: TIPO_MIME[formato] });
}

/** Hands the file to the browser as a download. */
export function baixarArquivo(arquivo: Blob, nome: string): void {
  const url = URL.createObjectURL(arquivo);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoked a little later: some browsers start the download asynchronously.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
