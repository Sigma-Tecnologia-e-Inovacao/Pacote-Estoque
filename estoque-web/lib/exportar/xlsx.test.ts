import { describe, expect, it } from 'vitest';
import { crc32, criarZip } from './zip';
import { gerarXlsx, serialExcel } from './xlsx';
import type { ColunaExport } from './tipos';

/** CRC-32 written bit by bit, independent from the table-driven one under test. */
function crc32Lento(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of dados) {
    c ^= byte;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface EntradaZip {
  nome: string;
  dados: Uint8Array;
  crc: number;
  tamanho: number;
}

/** Reads a stored (uncompressed) ZIP through its central directory. */
function lerZip(bytes: Uint8Array): EntradaZip[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End of central directory: the last 22 bytes (there is no comment).
  const fim = bytes.length - 22;
  expect(v.getUint32(fim, true)).toBe(0x06054b50);
  const total = v.getUint16(fim + 10, true);
  let pos = v.getUint32(fim + 16, true);
  const entradas: EntradaZip[] = [];
  for (let i = 0; i < total; i++) {
    expect(v.getUint32(pos, true)).toBe(0x02014b50);
    const crc = v.getUint32(pos + 16, true);
    const tamanho = v.getUint32(pos + 24, true);
    const tamNome = v.getUint16(pos + 28, true);
    const deslocamento = v.getUint32(pos + 42, true);
    const nome = new TextDecoder().decode(
      bytes.subarray(pos + 46, pos + 46 + tamNome),
    );
    // Local header: same signature, then the data right after the name.
    expect(v.getUint32(deslocamento, true)).toBe(0x04034b50);
    const nomeLocal = v.getUint16(deslocamento + 26, true);
    const inicio = deslocamento + 30 + nomeLocal;
    entradas.push({
      nome,
      crc,
      tamanho,
      dados: bytes.subarray(inicio, inicio + tamanho),
    });
    pos += 46 + tamNome;
  }
  return entradas;
}

const texto = (e: EntradaZip) => new TextDecoder().decode(e.dados);
const arquivo = (entradas: EntradaZip[], nome: string) => {
  const achada = entradas.find(e => e.nome === nome);
  expect(achada, `entry ${nome}`).toBeDefined();
  return texto(achada as EntradaZip);
};

describe('crc32', () => {
  it('matches the well-known check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('matches an independent bitwise implementation', () => {
    const amostras = [
      new Uint8Array(0),
      new TextEncoder().encode('estoque'),
      Uint8Array.from({ length: 1000 }, (_, i) => (i * 37) % 256),
    ];
    for (const amostra of amostras) {
      expect(crc32(amostra)).toBe(crc32Lento(amostra));
    }
  });
});

describe('criarZip', () => {
  it('writes a ZIP that can be read back: signatures, names, sizes and CRCs', () => {
    const zip = criarZip([
      { nome: 'a.txt', conteudo: 'olá' },
      { nome: 'dir/b.bin', conteudo: Uint8Array.from([1, 2, 3, 250]) },
    ]);

    expect(Array.from(zip.subarray(0, 2))).toEqual([0x50, 0x4b]); // "PK"
    const entradas = lerZip(zip);
    expect(entradas.map(e => e.nome)).toEqual(['a.txt', 'dir/b.bin']);
    expect(texto(entradas[0])).toBe('olá');
    expect(Array.from(entradas[1].dados)).toEqual([1, 2, 3, 250]);
    for (const e of entradas) {
      expect(e.crc).toBe(crc32Lento(e.dados));
      expect(e.tamanho).toBe(e.dados.length);
    }
  });
});

interface Linha {
  nome?: string | null;
  n?: number | null;
  data?: Date | null;
}

const COLUNAS: ColunaExport<Linha>[] = [
  { header: 'Nome', valor: l => l.nome },
  { header: 'Saldo', tipo: 'decimal', valor: l => l.n },
  { header: 'Qtd', tipo: 'inteiro', valor: l => l.n },
  { header: 'Valor (R$)', tipo: 'moeda', valor: l => l.n },
  { header: 'Dia', tipo: 'data', valor: l => l.data },
  { header: 'Quando', tipo: 'dataHora', valor: l => l.data },
];

const planilha = (linhas: Linha[], nome?: string) =>
  lerZip(gerarXlsx(COLUNAS, linhas, nome));

describe('gerarXlsx', () => {
  it('is a ZIP with the parts of a workbook, each with a valid CRC', () => {
    const entradas = planilha([{ nome: 'a' }]);

    expect(entradas.map(e => e.nome)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    for (const e of entradas) {
      expect(e.crc).toBe(crc32Lento(e.dados));
    }
    expect(arquivo(entradas, '[Content_Types].xml')).toContain(
      '/xl/worksheets/sheet1.xml',
    );
    expect(arquivo(entradas, 'xl/workbook.xml')).toContain('name="Lista"');
  });

  it('names the sheet as asked, without the characters Excel forbids', () => {
    const entradas = planilha([], 'Itens: a/b?');

    expect(arquivo(entradas, 'xl/workbook.xml')).toContain(
      'name="Itens  a b "',
    );
  });

  it('writes the header in bold style with the column names, and freezes it with a filter', () => {
    const folha = arquivo(
      planilha([{ nome: 'a' }]),
      'xl/worksheets/sheet1.xml',
    );

    expect(folha).toContain(
      '<c r="A1" s="1" t="inlineStr"><is><t>Nome</t></is></c>',
    );
    expect(folha).toContain('<c r="F1" s="1" t="inlineStr"><is><t>Quando</t>');
    expect(folha).toContain('state="frozen"');
    expect(folha).toContain('<autoFilter ref="A1:F2"/>');
  });

  it('writes numbers as numbers (<v>), with the style of their type', () => {
    const folha = arquivo(
      planilha([{ n: 1234.5 }]),
      'xl/worksheets/sheet1.xml',
    );

    expect(folha).toContain('<c r="B2" s="3"><v>1234.5</v></c>'); // decimal
    expect(folha).toContain('<c r="C2" s="2"><v>1234.5</v></c>'); // inteiro
    expect(folha).toContain('<c r="D2" s="4"><v>1234.5</v></c>'); // moeda
    // Numbers are never written as text.
    expect(folha).not.toMatch(/<c r="B2"[^>]*t="inlineStr"/);
  });

  it('writes dates as Excel serial numbers with a date style', () => {
    const folha = arquivo(
      planilha([{ data: new Date(2026, 9, 14, 13, 30) }]),
      'xl/worksheets/sheet1.xml',
    );
    const dia = serialExcel(new Date(2026, 9, 14));
    const hora = serialExcel(new Date(2026, 9, 14, 13, 30));

    expect(folha).toContain(`<c r="E2" s="5"><v>${dia}</v></c>`);
    expect(folha).toContain(`<c r="F2" s="6"><v>${hora}</v></c>`);
    expect(hora - dia).toBeCloseTo(13.5 / 24, 8);
  });

  it('serialExcel: 1899-12-30 is 0 and 1900-03-01 is 61 (Excel counts the fake leap day)', () => {
    expect(serialExcel(new Date(1899, 11, 30))).toBe(0);
    expect(serialExcel(new Date(1900, 2, 1))).toBe(61);
    expect(serialExcel(new Date(2026, 0, 1))).toBe(46023);
  });

  it('escapes the XML in texts and drops control characters', () => {
    const folha = arquivo(
      planilha([{ nome: `a & b < c > "d" \u0001` }]),
      'xl/worksheets/sheet1.xml',
    );

    expect(folha).toContain('a &amp; b &lt; c &gt; &quot;d&quot; ');
    expect(folha).not.toContain('\u0001');
  });

  it('writes no cell for empty values, but keeps the row', () => {
    const folha = arquivo(
      planilha([{ nome: null, n: null, data: null }]),
      'xl/worksheets/sheet1.xml',
    );

    expect(folha).toContain('<row r="2"></row>');
  });

  it('numbers the rows from 2 (the header is row 1) and the dimension covers them all', () => {
    const folha = arquivo(
      planilha([{ nome: 'a' }, { nome: 'b' }, { nome: 'c' }]),
      'xl/worksheets/sheet1.xml',
    );

    expect(folha).toContain('<row r="4">');
    expect(folha).toContain('<dimension ref="A1:F4"/>');
  });

  it('declares number formats for money (R$), date and date-time in the styles', () => {
    const estilos = arquivo(planilha([]), 'xl/styles.xml');

    expect(estilos).toContain('R$');
    expect(estilos).toContain('dd/mm/yyyy');
    expect(estilos).toContain('dd/mm/yyyy\\ hh:mm');
    expect(estilos).toContain('<cellXfs count="7">');
  });

  it('keeps accents in the file (UTF-8)', () => {
    const folha = arquivo(
      planilha([{ nome: 'Ação — µF' }]),
      'xl/worksheets/sheet1.xml',
    );

    expect(folha).toContain('Ação — µF');
  });
});
