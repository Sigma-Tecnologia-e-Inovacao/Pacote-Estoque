import { describe, expect, it } from 'vitest';
import { montarArquivo } from './index';

/** jsdom's Blob has no arrayBuffer(): read it the way a browser would. */
const lerBytes = (arquivo: Blob) =>
  new Promise<Uint8Array>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(new Uint8Array(leitor.result as ArrayBuffer));
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsArrayBuffer(arquivo);
  });

describe('montarArquivo (CSV)', () => {
  it('o arquivo baixado começa com o BOM UTF-8 (EF BB BF) e mantém o separador ";"', async () => {
    const arquivo = montarArquivo(
      'csv',
      [
        { header: 'Descrição', valor: (l: { d: string }) => l.d },
        { header: 'Quantidade', tipo: 'decimal', valor: () => 1.5 },
      ],
      [{ d: 'Fusível ação' }],
    );

    const bytes = await lerBytes(arquivo);

    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const texto = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    expect(texto).toBe('﻿Descrição;Quantidade\r\nFusível ação;1,5\r\n');
    expect(arquivo.type).toContain('text/csv');
  });
});
