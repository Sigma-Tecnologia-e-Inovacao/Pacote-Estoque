import { describe, expect, it } from 'vitest';
import {
  fimExclusivoDoPeriodo,
  ehSoData,
  limiteFinal,
  limiteInicial,
} from './periodo';

describe('fimExclusivoDoPeriodo', () => {
  it('a date without time covers the whole day (exclusive bound is the next day)', () => {
    expect(fimExclusivoDoPeriodo('2026-10-31').toISOString()).toBe(
      '2026-11-01T00:00:00.000Z',
    );
  });

  it('a full timestamp is inclusive to the millisecond', () => {
    expect(
      fimExclusivoDoPeriodo('2026-10-31T12:00:00.000Z').toISOString(),
    ).toBe('2026-10-31T12:00:00.001Z');
  });
});

describe('limites do período digitado', () => {
  it('treats a plain date as a calendar day to be cut in the time zone', () => {
    expect(ehSoData('2026-10-14')).toBe(true);
    expect(ehSoData('2026-10-14T10:00:00Z')).toBe(false);
    expect(limiteInicial('2026-10-14')).toEqual({ data: '2026-10-14' });
    expect(limiteFinal('2026-10-14')).toEqual({ data: '2026-10-14' });
  });

  it('keeps a timestamp as an exact instant (ate becomes exclusive)', () => {
    expect(limiteInicial('2026-10-14T10:00:00Z')).toEqual({
      instante: new Date('2026-10-14T10:00:00Z'),
    });
    expect(limiteFinal('2026-10-14T10:00:00Z')).toEqual({
      instante: new Date('2026-10-14T10:00:00.001Z'),
    });
  });

  it('returns nothing when no bound was given', () => {
    expect(limiteInicial(undefined)).toEqual({});
    expect(limiteFinal(undefined)).toEqual({});
  });
});
