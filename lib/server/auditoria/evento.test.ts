import { describe, expect, it } from 'vitest';
import {
  mudancasDeCampos,
  resumoDeMudancas,
  valorLegivel,
} from './evento';

describe('valorLegivel', () => {
  it('writes empty values as a dash and booleans in Portuguese', () => {
    expect(valorLegivel(null)).toBe('—');
    expect(valorLegivel(undefined)).toBe('—');
    expect(valorLegivel('')).toBe('—');
    expect(valorLegivel(true)).toBe('sim');
    expect(valorLegivel(false)).toBe('não');
    expect(valorLegivel(0)).toBe('0');
    expect(valorLegivel('x')).toBe('x');
  });
});

describe('mudancasDeCampos', () => {
  const campos = { nome: 'Nome', ativo: 'Ativo', senha: 'Senha' };

  it('lists only the fields that really changed, with how they were and are', () => {
    const mudancas = mudancasDeCampos(
      { nome: 'CX', ativo: true },
      { nome: 'Caixa', ativo: true },
      campos,
    );

    expect(mudancas).toEqual([{ campo: 'Nome', antes: 'CX', depois: 'Caixa' }]);
  });

  it('ignores a field that was not sent and one that is not in the list', () => {
    const mudancas = mudancasDeCampos(
      { nome: 'CX', ativo: true, outro: 1 },
      { ativo: false, outro: 2 },
      campos,
    );

    expect(mudancas).toEqual([{ campo: 'Ativo', antes: 'sim', depois: 'não' }]);
  });

  it('without the previous version, lists the new value of every field sent', () => {
    expect(mudancasDeCampos(null, { nome: 'CX' }, campos)).toEqual([
      { campo: 'Nome', antes: '—', depois: 'CX' },
    ]);
  });

  it('reports a hidden field as changed without ever writing its value', () => {
    const mudancas = mudancasDeCampos(
      { senha: 'hash-antigo' },
      { senha: 'segredo-novo' },
      campos,
      ['senha'],
    );

    expect(JSON.stringify(mudancas)).not.toContain('segredo-novo');
    expect(JSON.stringify(mudancas)).not.toContain('hash-antigo');
    expect(resumoDeMudancas(mudancas)).toBe('Senha: alterado');
  });
});

describe('resumoDeMudancas', () => {
  it('joins the changes in one sentence', () => {
    expect(
      resumoDeMudancas([
        { campo: 'Nome', antes: 'CX', depois: 'Caixa' },
        { campo: 'Ativo', antes: 'sim', depois: 'não' },
      ]),
    ).toBe('Nome: de CX para Caixa; Ativo: de sim para não');
  });

  it('has no summary when nothing changed', () => {
    expect(resumoDeMudancas([])).toBe('');
  });
});
