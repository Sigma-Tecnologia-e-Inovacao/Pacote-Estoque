import { describe, expect, it } from 'vitest';
import { BOM, gerarCsv } from './csv';
import type { ColunaExport } from './tipos';

interface Linha {
  texto?: string | null;
  numero?: number | null;
  data?: Date | null;
}

const COLUNAS: ColunaExport<Linha>[] = [
  { header: 'Texto', valor: l => l.texto },
  { header: 'Número', tipo: 'decimal', valor: l => l.numero },
  { header: 'Valor (R$)', tipo: 'moeda', valor: l => l.numero },
  { header: 'Data', tipo: 'data', valor: l => l.data },
  { header: 'Data/hora', tipo: 'dataHora', valor: l => l.data },
];

describe('gerarCsv', () => {
  it('starts with the UTF-8 BOM, so Excel opens the accents right', () => {
    const csv = gerarCsv(COLUNAS, []);

    expect(csv.startsWith(BOM)).toBe(true);
    expect(BOM).toBe('﻿');
  });

  it('separates fields with ";" and lines with CRLF, with the column names as header', () => {
    const csv = gerarCsv(COLUNAS, [{ texto: 'a', numero: 1 }]);

    expect(csv).toBe(
      `${BOM}Texto;Número;Valor (R$);Data;Data/hora\r\na;1;1,00;;\r\n`,
    );
  });

  it('writes numbers with the decimal comma and no thousands separator', () => {
    const csv = gerarCsv(COLUNAS, [{ numero: 1234.5 }, { numero: 0.125 }]);
    const [, a, b] = csv.split('\r\n');

    expect(a).toBe(';1234,5;1234,50;;');
    expect(b).toBe(';0,125;0,13;;');
  });

  it('writes money with two decimals, even for round values', () => {
    const csv = gerarCsv(COLUNAS, [{ numero: 12 }]);

    expect(csv.split('\r\n')[1]).toBe(';12;12,00;;');
  });

  it('writes dates as dd/mm/aaaa, and date and time as dd/mm/aaaa hh:mm', () => {
    const csv = gerarCsv(COLUNAS, [{ data: new Date(2026, 9, 5, 8, 7) }]);

    expect(csv.split('\r\n')[1]).toBe(';;;05/10/2026;05/10/2026 08:07');
  });

  it('leaves empty cells for missing values (null, undefined, invalid date)', () => {
    const csv = gerarCsv(COLUNAS, [
      { texto: null, numero: null, data: null },
      { numero: Number.NaN, data: new Date('invalid') },
    ]);
    const [, a, b] = csv.split('\r\n');

    expect(a).toBe(';;;;');
    expect(b).toBe(';;;;');
  });

  it('quotes a field with the separator, a quote or a line break, doubling the quotes', () => {
    const csv = gerarCsv(COLUNAS, [
      { texto: 'a;b' },
      { texto: 'diz "oi"' },
      { texto: 'linha 1\nlinha 2' },
    ]);
    const corpo = csv.slice(BOM.length);

    expect(corpo).toContain('\r\n"a;b";');
    expect(corpo).toContain('\r\n"diz ""oi""";');
    expect(corpo).toContain('\r\n"linha 1\nlinha 2";');
  });

  it('quotes a header that has the separator too', () => {
    const csv = gerarCsv(
      [{ header: 'a;b', valor: () => 'x' }],
      [{ texto: 'x' }],
    );

    expect(csv).toBe(`${BOM}"a;b"\r\nx\r\n`);
  });

  it('protects a text that a spreadsheet could take for a formula', () => {
    const csv = gerarCsv(COLUNAS, [
      { texto: '=SOMA(A1:A2)' },
      { texto: '+1' },
      { texto: '-1' },
      { texto: '@cmd' },
    ]);
    const linhas = csv.split('\r\n').slice(1, 5);

    expect(linhas.map(l => l.split(';')[0])).toEqual([
      "'=SOMA(A1:A2)",
      "'+1",
      "'-1",
      "'@cmd",
    ]);
  });

  it('does not touch a negative NUMBER (only text is protected)', () => {
    const csv = gerarCsv(COLUNAS, [{ numero: -5 }]);

    expect(csv.split('\r\n')[1]).toBe(';-5;-5,00;;');
  });

  it('keeps accents and symbols as they are', () => {
    const csv = gerarCsv(COLUNAS, [{ texto: 'Ação — µF' }]);

    expect(csv).toContain('Ação — µF');
  });
});
