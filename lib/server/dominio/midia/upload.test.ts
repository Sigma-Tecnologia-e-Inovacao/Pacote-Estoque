import { describe, expect, it } from 'vitest';
import { extensaoDoNomeOriginal, validarUpload } from './upload';

const mp4 = Buffer.concat([
  Buffer.from([0, 0, 0, 0x20]),
  Buffer.from('ftypisom'),
  Buffer.alloc(32),
]);
const webm = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.alloc(32),
]);
const glb = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(32)]);
const step = Buffer.from('ISO-10303-21;\nHEADER;\n');
const MB = 1024 * 1024;

describe('validarUpload', () => {
  it('accepts mp4 and webm videos, with the folder and extension the server decides', () => {
    expect(validarUpload('VIDEO', 'Demo.MP4', 10, mp4, 800 * MB)).toEqual({
      ok: true,
      formato: { extensao: 'mp4', pasta: 'videos', glb: false },
    });
    expect(validarUpload('VIDEO', 'x.webm', 10, webm, 800 * MB)).toEqual({
      ok: true,
      formato: { extensao: 'webm', pasta: 'videos', glb: false },
    });
  });

  it('accepts STEP (.stp/.step, even with BOM or blank before) and GLB', () => {
    expect(
      validarUpload('MODELO3D', 'peca.step', 10, step, 200 * MB),
    ).toMatchObject({
      ok: true,
      formato: { extensao: 'step', pasta: 'modelos', glb: false },
    });
    expect(
      validarUpload('MODELO3D', 'peca.STP', 10, step, 200 * MB),
    ).toMatchObject({ ok: true, formato: { extensao: 'stp' } });
    const comBom = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('\n ISO-10303-21;'),
    ]);
    expect(validarUpload('MODELO3D', 'p.stp', 10, comBom, 200 * MB).ok).toBe(
      true,
    );
    expect(validarUpload('MODELO3D', 'p.glb', 10, glb, 200 * MB)).toMatchObject(
      { ok: true, formato: { extensao: 'glb', glb: true } },
    );
  });

  it.each([
    ['VIDEO', 'filme.avi'],
    ['VIDEO', 'filme.mov'],
    ['VIDEO', 'filme'],
    ['VIDEO', 'peca.glb'],
    ['MODELO3D', 'video.mp4'],
    ['MODELO3D', 'modelo.obj'],
    ['MODELO3D', 'a.glb.exe'],
  ] as const)('refuses by extension: %s %s', (tipo, nome) => {
    expect(validarUpload(tipo, nome, 10, mp4, 800 * MB)).toEqual({
      ok: false,
      motivo: 'EXTENSAO',
    });
  });

  it('refuses a content that does not match the extension', () => {
    expect(validarUpload('VIDEO', 'x.mp4', 10, webm, MB).ok).toBe(false);
    expect(validarUpload('VIDEO', 'x.webm', 10, mp4, MB).ok).toBe(false);
    expect(validarUpload('MODELO3D', 'x.glb', 10, step, MB).ok).toBe(false);
    expect(validarUpload('MODELO3D', 'x.stp', 10, glb, MB)).toEqual({
      ok: false,
      motivo: 'ASSINATURA',
    });
  });

  it('refuses an empty file and one over the limit (the limit itself is allowed)', () => {
    expect(validarUpload('VIDEO', 'x.mp4', 0, mp4, MB)).toEqual({
      ok: false,
      motivo: 'VAZIO',
    });
    expect(validarUpload('VIDEO', 'x.mp4', MB + 1, mp4, MB)).toEqual({
      ok: false,
      motivo: 'GRANDE',
    });
    expect(validarUpload('VIDEO', 'x.mp4', MB, mp4, MB).ok).toBe(true);
  });

  it('takes the extension from the last dot of the name, without path', () => {
    expect(extensaoDoNomeOriginal('C:\\fakepath\\Peca v2.STEP')).toBe('step');
    expect(extensaoDoNomeOriginal('a.b/c')).toBe('');
    expect(extensaoDoNomeOriginal('semponto')).toBe('');
  });
});

describe('validarUpload (APRESENTACAO: video or PDF)', () => {
  const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n');
  const pdfComLixoAntes = Buffer.concat([Buffer.from('xx\n'), pdf]);

  it('accepts a PDF into the apresentacao folder, by extension and by %PDF-', () => {
    expect(
      validarUpload('APRESENTACAO', 'Institucional.PDF', 10, pdf, MB),
    ).toEqual({
      ok: true,
      formato: { extensao: 'pdf', pasta: 'apresentacao', glb: false },
    });
    expect(
      validarUpload('APRESENTACAO', 'a.pdf', 10, pdfComLixoAntes, MB).ok,
    ).toBe(true);
  });

  it('refuses a PDF whose first KB has no %PDF-, and a PDF with a video signature', () => {
    expect(
      validarUpload(
        'APRESENTACAO',
        'a.pdf',
        10,
        Buffer.from('<html>oi</html>'),
        MB,
      ),
    ).toEqual({ ok: false, motivo: 'ASSINATURA' });
    expect(validarUpload('APRESENTACAO', 'a.pdf', 10, mp4, MB).ok).toBe(false);
    const longe = Buffer.concat([Buffer.alloc(1100, 0x20), pdf]);
    expect(validarUpload('APRESENTACAO', 'a.pdf', 10, longe, MB).ok).toBe(
      false,
    );
  });

  it('accepts mp4 and webm videos into the same folder', () => {
    expect(validarUpload('APRESENTACAO', 'a.mp4', 10, mp4, MB)).toMatchObject({
      ok: true,
      formato: { extensao: 'mp4', pasta: 'apresentacao' },
    });
    expect(validarUpload('APRESENTACAO', 'a.webm', 10, webm, MB).ok).toBe(true);
  });

  it('refuses a video with a PDF signature and other extensions (pptx, glb, mov)', () => {
    expect(validarUpload('APRESENTACAO', 'a.mp4', 10, pdf, MB).ok).toBe(false);
    for (const nome of ['a.pptx', 'a.glb', 'a.mov', 'a.step', 'a']) {
      expect(validarUpload('APRESENTACAO', nome, 10, pdf, MB)).toEqual({
        ok: false,
        motivo: 'EXTENSAO',
      });
    }
  });

  it('a PDF is not accepted where a video is expected, and the size rules still apply', () => {
    expect(validarUpload('VIDEO', 'a.pdf', 10, pdf, MB)).toEqual({
      ok: false,
      motivo: 'EXTENSAO',
    });
    expect(validarUpload('APRESENTACAO', 'a.pdf', 0, pdf, MB).ok).toBe(false);
    expect(validarUpload('APRESENTACAO', 'a.pdf', MB + 1, pdf, MB)).toEqual({
      ok: false,
      motivo: 'GRANDE',
    });
  });
});
