import { describe, expect, it } from 'vitest';
import {
  contentTypeDe,
  ehPastaPublica,
  extensaoDe,
  nomeSeguro,
} from './pastas';

const UUID = '0b8f3a52-9c1e-4d7a-8f20-3c5d6e7f8a9b';

describe('pastas e nomes seguros (path traversal)', () => {
  it.each(['videos', 'modelos', 'apresentacao'])('%s is a public folder', p => {
    expect(ehPastaPublica(p)).toBe(true);
  });

  it.each([
    '',
    '.tmp',
    '..',
    'uploads',
    'VIDEOS',
    'videos/',
    '../videos',
    'itens',
  ])('"%s" is not a public folder (the root and .tmp are never served)', p => {
    expect(ehPastaPublica(p)).toBe(false);
  });

  it.each([
    `${UUID}.mp4`,
    `${UUID}.glb`,
    `${UUID}.stp`,
    `1730000000000-${UUID}.mp4`, // name given by the old catalog
  ])('accepts %s', nome => {
    expect(nomeSeguro(nome)).toBe(true);
  });

  it.each([
    '../etc/passwd',
    '..',
    `../${UUID}.mp4`,
    `..%2f${UUID}.mp4`,
    `a/${UUID}.mp4`,
    `a\\${UUID}.mp4`,
    `${UUID}.mp4/..`,
    `${UUID}.mp4\0.png`,
    `${UUID}.exe`,
    `${UUID}.svg`,
    `${UUID}.html`,
    `${UUID}`,
    `${UUID}.MP4`, // the server only generates lowercase
    `.${UUID}.mp4`,
    'video.mp4',
    '',
    `${UUID}.mp4 `,
    `${UUID}..mp4`,
  ])('refuses %j', nome => {
    expect(nomeSeguro(nome)).toBe(false);
  });

  it('maps extensions to content types, including STEP and GLB', () => {
    expect(contentTypeDe(`${UUID}.stp`)).toBe('model/step');
    expect(contentTypeDe(`${UUID}.step`)).toBe('model/step');
    expect(contentTypeDe(`${UUID}.glb`)).toBe('model/gltf-binary');
    expect(contentTypeDe(`${UUID}.mp4`)).toBe('video/mp4');
    expect(contentTypeDe(`${UUID}.webm`)).toBe('video/webm');
    expect(contentTypeDe(`${UUID}.pdf`)).toBe('application/pdf');
    expect(contentTypeDe('qualquer.coisa')).toBeNull();
    expect(extensaoDe(`1730000000000-${UUID}.webm`)).toBe('webm');
  });
});
