import { describe, expect, it, vi } from 'vitest';
import {
  filtrarNumero,
  selecionarAoFocar,
  unidadeInteira,
  validarNumero,
} from './numerico';

describe('filtrarNumero', () => {
  it('drops letters and symbols as they are typed', () => {
    expect(filtrarNumero('abc')).toBe('');
    expect(filtrarNumero('1a2b3')).toBe('123');
    expect(filtrarNumero('-5')).toBe('5');
    expect(filtrarNumero('R$ 12')).toBe('12');
  });

  it('keeps every digit and separator typed: it never changes the number silently (F-01)', () => {
    expect(filtrarNumero('2,5')).toBe('2,5');
    expect(filtrarNumero('2.5')).toBe('2.5');
    expect(filtrarNumero('1,2345')).toBe('1,2345');
    expect(filtrarNumero('1.234,50')).toBe('1.234,50');
    expect(filtrarNumero('1,5,5')).toBe('1,5,5');
  });

  it('keeps an empty text and a lone separator while typing', () => {
    expect(filtrarNumero('')).toBe('');
    expect(filtrarNumero('3,')).toBe('3,');
  });
});

describe('validarNumero (F-01)', () => {
  it.each(['', '  ', '5', '0', '12', '2,5', '2.5', '0,125', '1234,5', '3,'])(
    'accepts %j',
    texto => expect(validarNumero(texto)).toBeNull(),
  );

  it('whole-number units refuse a separator, with a message, instead of dropping it', () => {
    for (const texto of ['2,5', '2.5', '1,2345', '2,0', '3,']) {
      expect(validarNumero(texto, { inteiro: true })).toMatch(/inteiro/);
    }
    expect(validarNumero('25', { inteiro: true })).toBeNull();
  });

  it('refuses more decimal places than the API takes (3 by default)', () => {
    expect(validarNumero('1,2345')).toMatch(/3 casas/);
    expect(validarNumero('1,234')).toBeNull();
    expect(validarNumero('12,345', { casas: 2 })).toMatch(/2 casas/);
  });

  it('refuses a thousands separator and an ambiguous point with three digits', () => {
    expect(validarNumero('1.234,50')).toMatch(/válido/);
    expect(validarNumero('1,2,3')).toMatch(/válido/);
    expect(validarNumero('1.234')).toMatch(/ambíguo/);
    expect(validarNumero('1.23')).toBeNull();
  });

  it('refuses text that is not a number', () => {
    expect(validarNumero('abc')).toMatch(/válido/);
    expect(validarNumero(',5')).toMatch(/válido/);
  });

  it('leaves the minus sign to the rule of the sign (a message of its own)', () => {
    expect(validarNumero('-2,5')).toBeNull();
    expect(validarNumero('-2,5', { inteiro: true })).toMatch(/inteiro/);
  });
});

describe('filtrarNumero: sinal', () => {
  it('drops the minus sign by default', () => {
    expect(filtrarNumero('-3')).toBe('3');
  });

  it('keeps one leading minus when asked, so the value can be refused with a message', () => {
    expect(filtrarNumero('-3', { sinal: true })).toBe('-3');
    expect(filtrarNumero('--3', { sinal: true })).toBe('-3');
    expect(filtrarNumero('3-', { sinal: true })).toBe('3');
    expect(filtrarNumero('-', { sinal: true })).toBe('-');
    expect(filtrarNumero('-1,5', { sinal: true })).toBe('-1,5');
  });
});

describe('unidadeInteira', () => {
  it.each(['UN', 'un', ' Un ', 'PÇ', 'pç', 'Pç.', 'CX', 'caixa', 'par', 'kit'])(
    'counts %s in whole numbers',
    unidade => expect(unidadeInteira(unidade)).toBe(true),
  );

  it.each(['m', 'MM', 'kg', 'L', 'rolo', '', null, undefined])(
    'allows decimals for %s',
    unidade => expect(unidadeInteira(unidade)).toBe(false),
  );
});

describe('selecionarAoFocar', () => {
  it('selects the whole content of the field', () => {
    const select = vi.fn();
    selecionarAoFocar({
      currentTarget: { select } as unknown as HTMLInputElement,
    });
    expect(select).toHaveBeenCalledOnce();
  });
});
