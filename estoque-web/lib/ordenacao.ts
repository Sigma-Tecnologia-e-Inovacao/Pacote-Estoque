import type { DataTableSort } from 'br-inova-design-system';

export type Direcao = 'asc' | 'desc';
export type Ordenacao = DataTableSort;

/** What a column hands over to be sorted: numbers and dates are compared by value, not as text. */
export type ValorOrdenavel =
  string | number | boolean | Date | null | undefined;

const collator = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true,
});

const vazio = (valor: ValorOrdenavel) =>
  valor === null ||
  valor === undefined ||
  valor === '' ||
  (typeof valor === 'number' && Number.isNaN(valor));

const comoNumero = (valor: ValorOrdenavel): number | null => {
  if (valor instanceof Date) return valor.getTime();
  if (typeof valor === 'number') return valor;
  if (typeof valor === 'boolean') return valor ? 1 : 0;
  return null;
};

/** Ascending comparison of two values: numbers and dates by value, text without case or accents. */
export function compararValores(a: ValorOrdenavel, b: ValorOrdenavel): number {
  const x = comoNumero(a);
  const y = comoNumero(b);
  if (x !== null && y !== null) return x - y;
  return collator.compare(String(a), String(b));
}

/**
 * Sorts a copy of `rows` by the chosen column. Empty values always go last
 * (in both directions); ties keep the original order. Without a sort (or a
 * column the table cannot read) the rows come back as they were.
 */
export function ordenarLinhas<T>(
  rows: readonly T[],
  sort: Ordenacao | null,
  acessor: (key: string) => ((row: T) => ValorOrdenavel) | undefined,
): T[] {
  const valor = sort ? acessor(sort.key) : undefined;
  if (!sort || !valor) return [...rows];
  const sentido = sort.direction === 'desc' ? -1 : 1;
  return rows
    .map((row, indice) => ({ row, indice, v: valor(row) }))
    .sort((p, q) => {
      const pv = vazio(p.v);
      const qv = vazio(q.v);
      if (pv || qv) return pv === qv ? p.indice - q.indice : pv ? 1 : -1;
      return compararValores(p.v, q.v) * sentido || p.indice - q.indice;
    })
    .map(par => par.row);
}

/** The sort kept in the URL of a list: `?ordem=quantidade&dir=desc`. */
export function lerOrdenacao<K extends string>(
  params: URLSearchParams,
  validas: readonly K[],
): { key: K; direction: Direcao } | null {
  const key = params.get('ordem');
  if (!key || !(validas as readonly string[]).includes(key)) return null;
  return {
    key: key as K,
    direction: params.get('dir') === 'desc' ? 'desc' : 'asc',
  };
}
