import { describe, expect, it } from 'vitest';
import { ehFracionada, quantidadeValida } from './quantidade';

describe('quantidadeValida', () => {
  const inteira = { fracionavel: false };
  const fracionavel = { fracionavel: true };

  it('accepts whole numbers in any unit', () => {
    expect(quantidadeValida(1, inteira)).toBe(true);
    expect(quantidadeValida(300, fracionavel)).toBe(true);
  });

  it('refuses a fraction in a unit that does not allow it (1,5 UN)', () => {
    expect(quantidadeValida(1.5, inteira)).toBe(false);
    expect(quantidadeValida(0.25, inteira)).toBe(false);
  });

  it('accepts up to 3 decimals in a fractional unit and refuses a 4th', () => {
    expect(quantidadeValida(2.5, fracionavel)).toBe(true);
    expect(quantidadeValida(0.125, fracionavel)).toBe(true);
    expect(quantidadeValida(0.1234, fracionavel)).toBe(false);
  });

  it('refuses zero, negatives and not-a-number', () => {
    for (const valor of [0, -1, NaN, Infinity]) {
      expect(quantidadeValida(valor, fracionavel)).toBe(false);
    }
  });

  it('says whether a number is a fraction', () => {
    expect(ehFracionada(2.5)).toBe(true);
    expect(ehFracionada(2)).toBe(false);
  });
});
