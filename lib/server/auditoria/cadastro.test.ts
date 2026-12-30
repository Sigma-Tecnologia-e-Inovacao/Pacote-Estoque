import { describe, expect, it } from 'vitest';
import {
  CAMPOS_NOME_ATIVO,
  eventoDeCriacaoDeCadastro,
  eventoDeEdicaoDeCadastro,
  eventoDeExclusaoDeCadastro,
} from './cadastro';

describe('eventos dos cadastros', () => {
  it('agrees the sentence with the gender of the cadastro', () => {
    expect(eventoDeCriacaoDeCadastro('categoria', 1, 'Parafusos').resumo).toBe(
      'Categoria cadastrada.',
    );
    expect(eventoDeCriacaoDeCadastro('projeto', 1, 'INOV067').resumo).toBe(
      'Projeto cadastrado.',
    );
    expect(eventoDeExclusaoDeCadastro('unidade', 1, 'CX').resumo).toBe(
      'Unidade excluída.',
    );
    expect(eventoDeExclusaoDeCadastro('usuario', 2, 'ana').resumo).toBe(
      'Usuário excluído.',
    );
  });

  it('keeps the name of what was deleted, so the log reads right after it is gone', () => {
    expect(eventoDeExclusaoDeCadastro('fabricante', 1, 'Omron')).toMatchObject({
      acao: 'EXCLUSAO',
      entidade: 'fabricante',
      entidadeId: 1,
      rotulo: 'Omron',
    });
  });

  it('reads fornecedor (not fabricante) in the log sentence', () => {
    expect(eventoDeExclusaoDeCadastro('fabricante', 1, 'Omron').resumo).toBe('Fornecedor excluído.');
  });

  it('describes an edition by what changed', () => {
    const evento = eventoDeEdicaoDeCadastro(
      'localizacao',
      2,
      'Gaveta 4',
      { nome: 'Gaveta 3', ativo: true },
      { nome: 'Gaveta 4', ativo: true },
      CAMPOS_NOME_ATIVO,
    );

    expect(evento).toMatchObject({
      acao: 'EDICAO',
      entidade: 'localizacao',
      rotulo: 'Gaveta 4',
      resumo: 'Nome: de Gaveta 3 para Gaveta 4',
    });
  });

  it('has no event for an edition that changed no field', () => {
    expect(
      eventoDeEdicaoDeCadastro(
        'localizacao',
        2,
        'Gaveta 3',
        { nome: 'Gaveta 3', ativo: true },
        { nome: 'Gaveta 3', ativo: true },
        CAMPOS_NOME_ATIVO,
      ),
    ).toBeNull();
  });
});
