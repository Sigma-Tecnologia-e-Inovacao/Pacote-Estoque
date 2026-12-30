import { describe, expect, it } from 'vitest';
import { semAcentoSql, termoDeBusca } from './sem-acento';

describe('busca sem acento (F-05)', () => {
  it('termoDeBusca tira acento, caixa e espaços das pontas, e deixa parcial', () => {
    expect(termoDeBusca('  Botão ')).toBe('%botao%');
    expect(termoDeBusca('LÂMPADA')).toBe('%lampada%');
    expect(termoDeBusca('Conceição')).toBe('%conceicao%');
  });

  it('termoDeBusca mantém % e _ como texto (escapados)', () => {
    expect(termoDeBusca('100%')).toBe('%100\\%%');
    expect(termoDeBusca('a_b')).toBe('%a\\_b%');
  });

  it('semAcentoSql troca cada letra acentuada (maiúscula e minúscula) pela letra simples', () => {
    const sql = semAcentoSql('item.descricao');
    const [, de, para] =
      /TRANSLATE\(item\.descricao, '([^']+)', '([^']+)'\)/.exec(
        sql,
      ) as RegExpExecArray;

    expect([...de]).toHaveLength([...para].length);
    for (const letra of 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ') {
      expect(de).toContain(letra);
    }
    expect(para).toMatch(/^[a-z]+$/);
    expect(sql.startsWith('LOWER(TRANSLATE(')).toBe(true);
  });

  it('cada letra do mapa vira a base certa', () => {
    const [, de, para] = /'([^']+)', '([^']+)'/.exec(
      semAcentoSql('x'),
    ) as RegExpExecArray;
    const mapa = new Map([...de].map((c, i) => [c, [...para][i]]));

    expect(mapa.get('ã')).toBe('a');
    expect(mapa.get('Ã')).toBe('a');
    expect(mapa.get('ç')).toBe('c');
    expect(mapa.get('Ç')).toBe('c');
    expect(mapa.get('ñ')).toBe('n');
    expect(mapa.get('ü')).toBe('u');
  });
});
