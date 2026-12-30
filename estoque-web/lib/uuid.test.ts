import { describe, expect, it } from 'vitest';
import { novoUuid } from './uuid';

describe('novoUuid', () => {
  it('gera um UUID v4 válido', () => {
    expect(novoUuid()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('não repete', () => {
    expect(new Set(Array.from({ length: 50 }, novoUuid)).size).toBe(50);
  });
});
