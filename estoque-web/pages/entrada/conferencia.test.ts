import { describe, expect, it } from 'vitest';
import { TipoSugestaoLinha } from '../../api/generated';
import type { LinhaDaPreviaDto } from '../../api/generated';
import {
  corpoDaImportacao,
  errosDaLinha,
  linhaInicial,
  quantidadeDigitada,
} from './conferencia';

const daNota = (over: Partial<LinhaDaPreviaDto> = {}): LinhaDaPreviaDto => ({
  nItem: 2,
  codigoFornecedor: '0012',
  descricao: 'CABO FLEXIVEL',
  ean: null,
  ncm: null,
  cfop: null,
  unidade: 'M',
  quantidade: 2.5,
  quantidadeOriginal: '2.5000',
  quantidadeInteira: false,
  valorUnitario: 3.45,
  valorTotal: 8.63,
  pedido: null,
  sugestao: {
    tipo: TipoSugestaoLinha.Nenhuma,
    itemNovo: {
      codigo: '0012',
      descricao: 'CABO FLEXIVEL',
      unidade: 'M',
      unidadeFracionavel: true,
      valorUnitario: 3.45,
    },
  },
  impedimentos: [],
  marcadaPorPadrao: true,
  ...over,
});

const padroes = { categoriaId: 1, projetoIds: [], localizacao: '' };

describe('conferência: lógica', () => {
  it('a quantidade da nota vai para o campo como o usuário a digitaria (vírgula, sem milhar)', () => {
    expect(quantidadeDigitada(2.5)).toBe('2,5');
    expect(quantidadeDigitada(1234)).toBe('1234');
    expect(quantidadeDigitada(0.125)).toBe('0,125');
  });

  it('a linha inicial vem do que o servidor sugeriu: o código com zero à esquerda é mantido', () => {
    const linha = linhaInicial(daNota());

    expect(linha).toMatchObject({
      nItem: 2,
      marcada: true,
      acao: 'CRIAR',
      quantidade: '2,5',
      projetoIds: null,
    });
    expect(linha.novoItem).toMatchObject({
      codigo: '0012',
      unidade: 'M',
      valorUnitario: '3,45',
      fabricante: '',
    });
  });

  it('o item novo começa com o emitente da nota como fabricante, limitado a 120 caracteres', () => {
    expect(linhaInicial(daNota(), 'KEYENCE BRASIL').novoItem.fabricante).toBe(
      'KEYENCE BRASIL',
    );
    expect(
      linhaInicial(daNota(), 'X'.repeat(150)).novoItem.fabricante,
    ).toHaveLength(120);
  });

  it('a linha com impedimento vem desmarcada', () => {
    expect(linhaInicial(daNota({ marcadaPorPadrao: false })).marcada).toBe(
      false,
    );
  });

  describe('errosDaLinha', () => {
    it('fração só passa em unidade fracionável', () => {
      const linha = linhaInicial(daNota());

      expect(errosDaLinha(linha, true, padroes)).toEqual({});
      expect(errosDaLinha(linha, false, padroes).quantidade).toMatch(/inteiro/);
    });

    it('exige o item em "Item existente" e recusa o baixado', () => {
      const linha = {
        ...linhaInicial(daNota()),
        acao: 'ENTRADA' as const,
        item: null,
      };
      expect(errosDaLinha(linha, true, padroes).item).toMatch(/Escolha o item/);

      const baixado = {
        ...linha,
        item: {
          id: 7,
          codigo: 'X',
          descricao: 'x',
          unidade: 'M',
          unidadeFracionavel: true,
          status: 'BAIXADO',
          possuiNp: false,
          quantidade: 0,
        },
      };
      expect(errosDaLinha(baixado, true, padroes).item).toMatch(/baixado/);
    });

    it('item novo precisa de categoria (da linha ou da nota), código, descrição e unidade', () => {
      const linha = linhaInicial(daNota());
      expect(
        errosDaLinha(linha, true, { ...padroes, categoriaId: null }).categoria,
      ).toBeDefined();

      const vazia = {
        ...linha,
        novoItem: {
          ...linha.novoItem,
          codigo: ' ',
          descricao: '',
          unidade: '',
        },
      };
      expect(Object.keys(errosDaLinha(vazia, true, padroes)).sort()).toEqual([
        'codigo',
        'descricao',
        'unidade',
      ]);
    });
  });

  describe('corpoDaImportacao', () => {
    it('manda só as linhas marcadas, nunca dado da nota além do XML', () => {
      const a = { ...linhaInicial(daNota({ nItem: 1 })), marcada: false };
      const b = linhaInicial(daNota({ nItem: 2 }));

      const corpo = corpoDaImportacao('<x/>', [a, b], {
        ...padroes,
        localizacao: ' Armário ',
      });

      expect(corpo.xml).toBe('<x/>');
      expect(corpo.categoriaIdPadrao).toBe(1);
      expect(corpo.localizacaoPadrao).toBe('Armário');
      expect(corpo.linhas.map(l => l.nItem)).toEqual([2]);
      expect(corpo.linhas[0]).toMatchObject({ acao: 'CRIAR', quantidade: 2.5 });
    });

    it('projetos da linha só vão quando o usuário os trocou; "Item existente" leva o itemId e a caixa do valor', () => {
      const existente = {
        ...linhaInicial(daNota()),
        acao: 'ENTRADA' as const,
        item: {
          id: 9,
          codigo: 'X',
          descricao: 'x',
          unidade: 'M',
          unidadeFracionavel: true,
          status: 'DISPONIVEL',
          possuiNp: false,
          quantidade: 1,
        },
        atualizarValorUnitario: true,
        projetoIds: [1],
        volume: '2',
      };

      const corpo = corpoDaImportacao('<x/>', [existente], {
        ...padroes,
        projetoIds: [9],
      });

      expect(corpo.projetoIds).toEqual([9]);
      expect(corpo.linhas[0]).toMatchObject({
        acao: 'ENTRADA',
        itemId: 9,
        atualizarValorUnitario: true,
        projetoIds: [1],
        volume: 2,
      });
    });
  });
});
