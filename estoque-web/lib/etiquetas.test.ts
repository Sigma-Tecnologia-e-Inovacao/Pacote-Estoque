import { describe, expect, it } from 'vitest';
import {
  MAXIMO_DE_ETIQUETAS,
  conteudoDoItem,
  conteudoDoLocal,
  emFolhas,
  etiquetaDoItem,
  etiquetaDoLocal,
  limitarEtiquetas,
} from './etiquetas';

describe('etiquetas', () => {
  it('o QR do local é END:<código> e o do item é ITM:<id>', () => {
    expect(conteudoDoLocal('END-12')).toBe('END:END-12');
    expect(conteudoDoItem(77)).toBe('ITM:77');
  });

  it('a etiqueta do local traz o caminho e o código; a do item, a descrição e o código', () => {
    expect(
      etiquetaDoLocal({
        id: 3,
        codigo: 'GAV-3',
        caminho: 'Armário A > Gaveta 3',
      }),
    ).toEqual({
      chave: 'local-3',
      qr: 'END:GAV-3',
      titulo: 'Armário A > Gaveta 3',
      codigo: 'GAV-3',
    });
    expect(
      etiquetaDoItem({ id: 9, codigo: 'RES-10K', descricao: 'Resistor 10k' }),
    ).toEqual({
      chave: 'item-9',
      qr: 'ITM:9',
      titulo: 'Resistor 10k',
      codigo: 'RES-10K',
    });
  });

  it('tira os ids repetidos e corta no máximo, avisando que cortou', () => {
    expect(limitarEtiquetas([4, 4, 5])).toEqual({ ids: [4, 5], cortado: false });
    const muitos = Array.from({ length: MAXIMO_DE_ETIQUETAS + 5 }, (_, i) => i + 1);
    const limitado = limitarEtiquetas(muitos);
    expect(limitado.ids).toHaveLength(MAXIMO_DE_ETIQUETAS);
    expect(limitado.cortado).toBe(true);
  });

  it('divide em folhas', () => {
    expect(emFolhas([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(emFolhas([], 2)).toEqual([]);
  });
});
