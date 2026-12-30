import { describe, expect, it } from 'vitest';
import { compararValores, lerOrdenacao, ordenarLinhas } from './ordenacao';
import type { ValorOrdenavel } from './ordenacao';

interface Linha {
  id: string;
  valor: ValorOrdenavel;
}

const linhas = (...valores: ValorOrdenavel[]): Linha[] =>
  valores.map((valor, i) => ({ id: `l${i + 1}`, valor }));

const ids = (rows: Linha[]) => rows.map(r => r.id);
const porValor = () => (row: Linha) => row.valor;

describe('compararValores', () => {
  it('compares numbers by value, not as text', () => {
    expect(compararValores(9, 10)).toBeLessThan(0);
    expect(compararValores(10, 9)).toBeGreaterThan(0);
    expect(compararValores(2.5, 2.5)).toBe(0);
  });

  it('compares dates by instant', () => {
    expect(
      compararValores(new Date(2026, 0, 9), new Date(2026, 0, 10)),
    ).toBeLessThan(0);
    expect(
      compararValores(new Date(2026, 11, 1), new Date(2026, 1, 1)),
    ).toBeGreaterThan(0);
  });

  it('compares text ignoring case and accents, with numbers inside it in natural order', () => {
    expect(compararValores('árvore', 'Arvore')).toBe(0);
    expect(compararValores('A2', 'A10')).toBeLessThan(0);
    expect(compararValores('b', 'A')).toBeGreaterThan(0);
  });
});

describe('ordenarLinhas', () => {
  it('sorts numbers by value (10 comes after 9)', () => {
    const rows = linhas(10, 9, 100, 1);

    expect(
      ids(ordenarLinhas(rows, { key: 'k', direction: 'asc' }, porValor)),
    ).toEqual(['l4', 'l2', 'l1', 'l3']);
  });

  it('sorts dates by value', () => {
    const rows = linhas(
      new Date(2026, 9, 14),
      new Date(2026, 8, 30),
      new Date(2026, 9, 2),
    );

    expect(
      ids(ordenarLinhas(rows, { key: 'k', direction: 'asc' }, porValor)),
    ).toEqual(['l2', 'l3', 'l1']);
  });

  it('descending reverses the order', () => {
    const rows = linhas(1, 3, 2);

    expect(
      ids(ordenarLinhas(rows, { key: 'k', direction: 'desc' }, porValor)),
    ).toEqual(['l2', 'l3', 'l1']);
  });

  it('puts empty values last in both directions', () => {
    const rows = linhas(null, 5, undefined, 1, '', Number.NaN);

    expect(
      ids(ordenarLinhas(rows, { key: 'k', direction: 'asc' }, porValor)),
    ).toEqual(['l4', 'l2', 'l1', 'l3', 'l5', 'l6']);
    expect(
      ids(ordenarLinhas(rows, { key: 'k', direction: 'desc' }, porValor)),
    ).toEqual(['l2', 'l4', 'l1', 'l3', 'l5', 'l6']);
  });

  it('is stable: equal values keep the original order, in both directions', () => {
    const rows = linhas(1, 1, 1);

    expect(
      ids(ordenarLinhas(rows, { key: 'k', direction: 'asc' }, porValor)),
    ).toEqual(['l1', 'l2', 'l3']);
    expect(
      ids(ordenarLinhas(rows, { key: 'k', direction: 'desc' }, porValor)),
    ).toEqual(['l1', 'l2', 'l3']);
  });

  it('without a sort, or for a column it cannot read, returns the rows as they were (a copy)', () => {
    const rows = linhas(3, 1, 2);

    const semOrdem = ordenarLinhas(rows, null, porValor);
    expect(ids(semOrdem)).toEqual(['l1', 'l2', 'l3']);
    expect(semOrdem).not.toBe(rows);
    expect(
      ids(ordenarLinhas(rows, { key: 'x', direction: 'asc' }, () => undefined)),
    ).toEqual(['l1', 'l2', 'l3']);
  });

  it('never changes the array it received', () => {
    const rows = linhas(3, 1, 2);

    ordenarLinhas(rows, { key: 'k', direction: 'asc' }, porValor);

    expect(ids(rows)).toEqual(['l1', 'l2', 'l3']);
  });

  it('asks the reader for the value of the chosen column', () => {
    const rows = [
      { id: 'a', n: 2, t: 'z' },
      { id: 'b', n: 1, t: 'y' },
    ];
    const leitor = (key: string) =>
      key === 'n'
        ? (r: (typeof rows)[number]) => r.n
        : (r: (typeof rows)[number]) => r.t;

    expect(
      ordenarLinhas(rows, { key: 'n', direction: 'asc' }, leitor).map(
        r => r.id,
      ),
    ).toEqual(['b', 'a']);
    expect(
      ordenarLinhas(rows, { key: 't', direction: 'desc' }, leitor).map(
        r => r.id,
      ),
    ).toEqual(['a', 'b']);
  });
});

describe('lerOrdenacao', () => {
  const validas = ['codigo', 'quantidade'] as const;

  it('reads the column and the direction from the URL', () => {
    expect(
      lerOrdenacao(new URLSearchParams('ordem=quantidade&dir=desc'), validas),
    ).toEqual({ key: 'quantidade', direction: 'desc' });
  });

  it('defaults to ascending', () => {
    expect(lerOrdenacao(new URLSearchParams('ordem=codigo'), validas)).toEqual({
      key: 'codigo',
      direction: 'asc',
    });
  });

  it('ignores a column that is not sortable, and an absent one', () => {
    expect(
      lerOrdenacao(new URLSearchParams('ordem=senha&dir=desc'), validas),
    ).toBeNull();
    expect(lerOrdenacao(new URLSearchParams('dir=desc'), validas)).toBeNull();
  });
});
