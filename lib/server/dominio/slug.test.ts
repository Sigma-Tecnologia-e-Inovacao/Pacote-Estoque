import { describe, expect, it } from 'vitest';
import { gerarSlug, gerarSlugUnico, slugValido } from './slug';

describe('slug', () => {
  it('lowers, removes accents and joins words with one hyphen', () => {
    expect(gerarSlug('  Braço Robótico  UR5e!! ', 160)).toBe(
      'braco-robotico-ur5e',
    );
    expect(gerarSlug('Ação -- Sensor (ótico)', 160)).toBe('acao-sensor-otico');
  });

  it('cuts to the limit without leaving a hyphen at the end', () => {
    expect(gerarSlug('aaaa bbbb cccc', 10)).toBe('aaaa-bbbb');
  });

  it('gives an empty slug for text without letters or digits', () => {
    expect(gerarSlug('!!! ???', 160)).toBe('');
  });

  it('validates the shape and the size', () => {
    expect(slugValido('braco-ur5', 160)).toBe(true);
    expect(slugValido('Braco', 160)).toBe(false);
    expect(slugValido('a--b', 160)).toBe(false);
    expect(slugValido('-a', 160)).toBe(false);
    expect(slugValido('a'.repeat(161), 160)).toBe(false);
  });

  it('adds -2, -3... until the slug is free', async () => {
    const usados = new Set(['robo', 'robo-2']);
    const slug = await gerarSlugUnico('Robô', async s => usados.has(s), {
      max: 160,
      padrao: 'x',
    });
    expect(slug).toBe('robo-3');
  });

  it('keeps the suffix inside the limit', async () => {
    const base = 'a'.repeat(10);
    const slug = await gerarSlugUnico(base, async s => s === base, {
      max: 10,
      padrao: 'x',
    });
    expect(slug).toBe('aaaaaaaa-2');
    expect(slug.length).toBeLessThanOrEqual(10);
  });

  it('uses the default when the text has nothing usable', async () => {
    expect(
      await gerarSlugUnico('???', async () => false, {
        max: 160,
        padrao: 'categoria',
      }),
    ).toBe('categoria');
  });
});
