import type { ColunaExport, TipoColuna, ValorCelula } from './tipos';

/** UTF-8 byte order mark: makes Excel open the accents correctly. */
export const BOM = '﻿';

/** Brazilian standard: `;` between fields (the comma is the decimal mark). */
const SEPARADOR = ';';
const FIM_DE_LINHA = '\r\n';

const dois = (n: number) => String(n).padStart(2, '0');

const dataBr = (d: Date) =>
  `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;

const dataHoraBr = (d: Date) =>
  `${dataBr(d)} ${dois(d.getHours())}:${dois(d.getMinutes())}`;

/** 1234.5 -> "1234,5": decimal comma, no thousands separator (it would break the column in a spreadsheet). */
const numeroBr = (n: number, casas?: number) =>
  (casas === undefined
    ? String(Math.round(n * 1e6) / 1e6)
    : n.toFixed(casas)
  ).replace('.', ',');

/** A text that a spreadsheet could take for a formula is written as text. */
const protegerFormula = (texto: string) =>
  /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;

function celula(valor: ValorCelula, tipo: TipoColuna): string {
  if (valor === null || valor === undefined || valor === '') return '';
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return '';
    return tipo === 'dataHora' ? dataHoraBr(valor) : dataBr(valor);
  }
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return '';
    return numeroBr(valor, tipo === 'moeda' ? 2 : undefined);
  }
  return protegerFormula(valor);
}

const escapar = (texto: string) =>
  /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;

/** The CSV text of a list: header row, then one row per item, with the BOM in front. */
export function gerarCsv<T>(
  colunas: readonly ColunaExport<T>[],
  linhas: readonly T[],
): string {
  const cabecalho = colunas.map(c => escapar(c.header)).join(SEPARADOR);
  const corpo = linhas.map(linha =>
    colunas
      .map(c => escapar(celula(c.valor(linha), c.tipo ?? 'texto')))
      .join(SEPARADOR),
  );
  return BOM + [cabecalho, ...corpo].join(FIM_DE_LINHA) + FIM_DE_LINHA;
}
