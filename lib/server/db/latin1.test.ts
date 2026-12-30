import { describe, expect, it } from 'vitest';
import { sanitizarParaLatin1, sanitizarValor } from './latin1';

const naoELatin1 = (texto: string) => /[^\u0000-ÿ]/.test(texto);

describe('sanitizarParaLatin1', () => {
  it('leaves Latin-1 text exactly as it is (accents, cedilla, ordinal marks)', () => {
    const texto = 'Ação: Çedilha ºª ²³ ÿ ÀÉÎÕÜ « » ¿¡ ©';
    expect(sanitizarParaLatin1(texto)).toBe(texto);
  });

  it('turns typographic punctuation into ASCII', () => {
    expect(sanitizarParaLatin1('RES-10K — Resistor 10k')).toBe(
      'RES-10K - Resistor 10k',
    );
    expect(sanitizarParaLatin1('a – b ‒ c − d ― e')).toBe('a - b - c - d - e');
    expect(sanitizarParaLatin1('“aspas” e ‘simples’ „baixas“')).toBe(
      '"aspas" e \'simples\' "baixas"',
    );
    expect(sanitizarParaLatin1('espera…')).toBe('espera...');
    expect(sanitizarParaLatin1('preço 5€')).toBe('preço 5EUR');
    expect(sanitizarParaLatin1('item • outro ™')).toBe('item * outro TM');
    expect(sanitizarParaLatin1('a → b ≤ c')).toBe('a -> b <= c');
  });

  it('turns the no-break and other exotic spaces into a plain space', () => {
    expect(sanitizarParaLatin1('10 kg')).toBe('10 kg');
    expect(sanitizarParaLatin1('a b c　d')).toBe('a b c d');
  });

  it('composes decomposed accents (NFC) so they stay accented', () => {
    const decomposto = 'Ação'; // "Ação" as base letters + combining marks
    expect(sanitizarParaLatin1(decomposto)).toBe('Ação');
  });

  it('keeps the base letter of what Latin-1 lacks', () => {
    expect(sanitizarParaLatin1('žŠőŘć')).toBe('zSoRc');
    expect(sanitizarParaLatin1('Łódź đ œ Œ ı')).toBe('Lódz d oe OE i');
  });

  it('removes what has no Latin-1 equivalent: emoji, CJK, symbols, surrogates, zero-width', () => {
    expect(sanitizarParaLatin1('ok 😀 fim')).toBe('ok  fim');
    expect(sanitizarParaLatin1('日本語 abc Ω ∑')).toBe(' abc  ');
    expect(sanitizarParaLatin1('a\uD83Db')).toBe('ab'); // lone surrogate
    expect(sanitizarParaLatin1('a​b﻿c')).toBe('abc');
  });

  it('never leaves a character outside Latin-1', () => {
    const todos = Array.from({ length: 0x3000 }, (_, i) =>
      String.fromCharCode(i),
    ).join('');
    expect(naoELatin1(sanitizarParaLatin1(todos + '😀'))).toBe(false);
  });

  it('does not touch ASCII, so ids, hashes, keys, e-mails and XML markup survive', () => {
    const casos = [
      '3f1c2a9e-5b7d-4e21-9c4a-0d6f8b1a2c33',
      'a'.repeat(64),
      '35210112345678000190550010001992121000000010',
      'ana@empresa.com.br',
      '<?xml version="1.0" encoding="UTF-8"?><nfeProc><x a="1">t</x></nfeProc>',
      '{"a":[1,2,{"b":"c"}]}',
    ];
    for (const caso of casos) {
      expect(sanitizarParaLatin1(caso)).toBe(caso);
    }
  });

  it('only changes the text content of an XML, never its structure', () => {
    const xml = '<xProd>Cabo “USB” — 2m…</xProd><infAdic>emoji 😀</infAdic>';
    expect(sanitizarParaLatin1(xml)).toBe(
      '<xProd>Cabo "USB" - 2m...</xProd><infAdic>emoji </infAdic>',
    );
  });

  it('is idempotent', () => {
    const texto = 'Ação — “x” 😀 5€ ž';
    const uma = sanitizarParaLatin1(texto);
    expect(sanitizarParaLatin1(uma)).toBe(uma);
  });
});

describe('sanitizarValor', () => {
  it('sanitizes strings inside arrays and plain objects, keys included', () => {
    expect(
      sanitizarValor({
        'chave — x': ['a – b', 1, { 'k…': 'v😀' }],
        n: 2,
        nulo: null,
      }),
    ).toEqual({ 'chave - x': ['a - b', 1, { 'k...': 'v' }], n: 2, nulo: null });
  });

  it('returns dates, numbers, booleans, null and buffers untouched', () => {
    const data = new Date('2026-10-23T00:00:00Z');
    const buffer = Buffer.from('—');
    expect(sanitizarValor(data)).toBe(data);
    expect(sanitizarValor(buffer)).toBe(buffer);
    expect(sanitizarValor(3)).toBe(3);
    expect(sanitizarValor(true)).toBe(true);
    expect(sanitizarValor(null)).toBeNull();
  });
});
