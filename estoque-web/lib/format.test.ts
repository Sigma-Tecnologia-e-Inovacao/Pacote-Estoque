import { describe, expect, it } from 'vitest';
import {
  formatMoney,
  formatMoneyInput,
  formatNumber,
  formatQuantity,
  formatSigned,
  parseDecimal,
  parseMoney,
} from './format';

describe('formatação', () => {
  it('formats numbers in pt-BR with up to 3 decimals', () => {
    expect(formatNumber(1234.5)).toBe('1.234,5');
    expect(formatNumber(0.125)).toBe('0,125');
    expect(formatQuantity(120, 'UN')).toBe('120 UN');
  });

  it('signs the history quantities with a real minus sign', () => {
    expect(formatSigned(50, 1)).toBe('+50');
    expect(formatSigned(10, -1)).toBe('−10');
  });
});

describe('parseDecimal', () => {
  it('accepts a comma or a dot as the decimal separator', () => {
    expect(parseDecimal('1,5')).toBe(1.5);
    expect(parseDecimal('1.5')).toBe(1.5);
  });

  it('returns null for an empty field and NaN for an invalid one', () => {
    expect(parseDecimal('  ')).toBeNull();
    expect(parseDecimal('abc')).toBeNaN();
  });
});

describe('dinheiro (reais, duas casas)', () => {
  it('formats in reais, pt-BR', () => {
    expect(formatMoney(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
    expect(formatMoney(0).replace(/\s/g, ' ')).toBe('R$ 0,00');
    expect(formatMoney(0.1 + 0.2).replace(/\s/g, ' ')).toBe('R$ 0,30');
  });

  it('shows the editable text with two decimals, a comma and no thousands separator', () => {
    expect(formatMoneyInput(12.5)).toBe('12,50');
    expect(formatMoneyInput(1234)).toBe('1234,00');
    expect(formatMoneyInput(null)).toBe('');
  });
});

describe('parseMoney', () => {
  it.each([
    ['12,5', 12.5],
    ['12.50', 12.5],
    ['12', 12],
    ['0,99', 0.99],
    ['R$ 12,50', 12.5],
    ['  7,05 ', 7.05],
  ])('accepts %s', (texto, esperado) => {
    expect(parseMoney(texto)).toBe(esperado);
  });

  it('returns null for an empty field', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('   ')).toBeNull();
    expect(parseMoney('R$ ')).toBeNull();
  });

  it.each(['-5', '12,345', 'abc', '1.234,50', '12,', ',5', '1e3', '12 34'])(
    'rejects %s as NaN (negative, more than two decimals, thousands separator or not a number)',
    texto => {
      expect(parseMoney(texto)).toBeNaN();
    },
  );
});
