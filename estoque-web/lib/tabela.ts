import type { DataTableColumn } from 'br-inova-design-system';
import { useCallback, useState } from 'react';
import type { ColunaExport, TipoColuna, ValorCelula } from './exportar';
import type { ValorOrdenavel } from './ordenacao';

/**
 * A column of a list, described once: how it is drawn (the `DataTable`
 * column), how it is sorted and how it is written to a CSV/Excel file. The
 * same description drives the table, the header sort button and the export,
 * so the three never drift apart.
 */
export interface EspecExport<T> {
  header?: string;
  tipo?: TipoColuna;
  valor: (row: T) => ValorCelula;
}

export interface ColunaApp<T> extends DataTableColumn<T> {
  /** Sorts by this column. Without `ordem`, the column is sorted by the server (the API key is the column `key`). */
  sortable?: boolean;
  /** The value to sort by on the client (numbers and dates stay numbers and dates). */
  ordem?: (row: T) => ValorOrdenavel;
  /**
   * The export of this column: header (default: the column header), type and
   * value; a list when the cell shows more than one datum (e.g. balance and
   * unit). Absent = not exported.
   */
  exportar?: EspecExport<T> | EspecExport<T>[];
  /** Only in the exported file: the table does not draw it (see `colunasDaTabela`). */
  soExportar?: boolean;
  /** The user may hide it (the "Colunas" chooser). Status and Ações never are. */
  ocultavel?: boolean;
}

/** The export columns of the visible columns, in the order of the table. */
export function colunasParaExportar<T>(
  colunas: readonly ColunaApp<T>[],
): ColunaExport<T>[] {
  return colunas.flatMap(coluna => {
    if (!coluna.exportar) return [];
    const especs = Array.isArray(coluna.exportar)
      ? coluna.exportar
      : [coluna.exportar];
    return especs.map(espec => ({
      header:
        espec.header ??
        (typeof coluna.header === 'string' ? coluna.header : coluna.key),
      tipo: espec.tipo,
      valor: espec.valor,
    }));
  });
}

/** The columns the table draws (those that exist only for the export are left out). */
export function colunasDaTabela<T>(
  colunas: readonly ColunaApp<T>[],
): ColunaApp<T>[] {
  return colunas.filter(coluna => !coluna.soExportar);
}

/** The reader of the sort value of a column, for `ordenarLinhas`. */
export function leitorDeOrdem<T>(colunas: readonly ColunaApp<T>[]) {
  return (key: string) => colunas.find(c => c.key === key)?.ordem;
}

const CHAVE_COLUNAS = 'estoque.colunas.';

function lerColunasOcultas(chave: string, padrao: string[]): string[] {
  try {
    const bruto = window.localStorage.getItem(CHAVE_COLUNAS + chave);
    // Nothing chosen yet: the list starts with the default hidden columns.
    const lista: unknown = bruto ? JSON.parse(bruto) : padrao;
    return Array.isArray(lista)
      ? lista.filter((k): k is string => typeof k === 'string')
      : [];
  } catch {
    return padrao;
  }
}

/**
 * The columns the user chose to hide in one list, remembered in this browser
 * (a per-viewer convenience: it never reaches the server).
 */
export function useColunasOcultas(chave: string, padrao: string[] = []) {
  const [ocultas, setOcultas] = useState<string[]>(() =>
    lerColunasOcultas(chave, padrao),
  );

  const definir = useCallback(
    (proximas: string[]) => {
      setOcultas(proximas);
      try {
        window.localStorage.setItem(
          CHAVE_COLUNAS + chave,
          JSON.stringify(proximas),
        );
      } catch {
        // Storage unavailable: the choice lasts only while the page is open.
      }
    },
    [chave],
  );

  return { ocultas, definir };
}
