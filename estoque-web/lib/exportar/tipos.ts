/** How a column is written to the file: numbers stay numbers, dates stay dates. */
export type TipoColuna =
  'texto' | 'inteiro' | 'decimal' | 'moeda' | 'data' | 'dataHora';

export type ValorCelula = string | number | Date | null | undefined;

/** One column of an exported list: the header and how to read the value of a row. */
export interface ColunaExport<T> {
  header: string;
  tipo?: TipoColuna;
  valor: (row: T) => ValorCelula;
}

export type FormatoExport = 'csv' | 'xlsx';
