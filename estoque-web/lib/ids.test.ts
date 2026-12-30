import { describe, expect, it } from 'vitest';
import { idDoTexto, idsDaSelecao } from './ids';

describe('ids numéricos', () => {
  it('lê um id inteiro positivo de um texto', () => {
    expect(idDoTexto('26')).toBe(26);
    expect(idDoTexto('4294967295')).toBe(4294967295);
  });

  it('descarta o que não é id: vazio, zero, negativo, decimal, uuid antigo', () => {
    for (const texto of [
      null,
      undefined,
      '',
      '0',
      '-3',
      '1.5',
      'abc',
      '3f2b8e0e-6d1c-4c7e-9a52-0b6f5d2a1c11',
      '12345678901',
    ]) {
      expect(idDoTexto(texto)).toBeNull();
    }
  });

  it('converte a seleção de um MultiSelectPopover em ids', () => {
    expect(idsDaSelecao([1, '2', 'x'])).toEqual([1, 2]);
  });
});
