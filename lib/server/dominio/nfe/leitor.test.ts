import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { digitoVerificadorConfere, lerNfe } from './leitor';
import { NfeInvalidaError } from './nota-fiscal';

const fixture = (nome: string): string =>
  readFileSync(join(process.cwd(), 'lib/server/testes/fixtures/nfe', nome), 'utf8');

const CHAVE_REAL = '35261013743249000139550010001992121828639625';

describe('lerNfe', () => {
  describe('o exemplo real (Keyence, 1 item)', () => {
    const nota = lerNfe(fixture('nfe-keyence-1-item.xml'));

    it('lê o cabeçalho campo a campo', () => {
      expect(nota.chave).toBe(CHAVE_REAL);
      expect(nota.numero).toBe('199212');
      expect(nota.serie).toBe('1');
      expect(nota.emitente).toEqual({
        cnpj: '13743249000139',
        nome: 'KEYENCE BRASIL COMERCIO DE PRODUTOS ELETRONICOS LTDA',
      });
      expect(nota.destinatarioCnpj).toBe('88379771000182');
      expect(nota.valorTotal).toBe(2758.16);
      expect(nota.autorizada).toBe(true);
      expect(nota.emitidaEm.toISOString()).toBe('2026-10-14T17:33:00.000Z');
      expect(nota.avisos).toEqual([]);
    });

    it('lê a linha 1 campo a campo', () => {
      expect(nota.linhas).toHaveLength(1);
      expect(nota.linhas[0]).toEqual({
        nItem: 1,
        codigoFornecedor: 'SL-M40H',
        descricao: 'ESPELHO DE CANTO PARA SERIE SL-C',
        ean: null,
        ncm: '70099200',
        cfop: '6106',
        unidade: 'UN',
        quantidade: 1,
        quantidadeOriginal: '1.0000',
        quantidadeInteira: true,
        valorUnitario: 2513.13,
        valorTotal: 2513.13,
        pedido: '10536165',
      });
    });

    it('ignora os grupos que não conhece (IBSCBS, imposto, transporte...)', () => {
      // The sample has the IBSCBS group of the tax reform: it did not break the reading.
      expect(fixture('nfe-keyence-1-item.xml')).toContain('<IBSCBS>');
      expect(nota.linhas).toHaveLength(1);
    });
  });

  describe('nota com 3 itens', () => {
    const nota = lerNfe(fixture('nfe-3-itens.xml'));

    it('trata det em lista e mantém a ordem', () => {
      expect(nota.linhas.map(l => l.nItem)).toEqual([1, 2, 3]);
      expect(nota.numero).toBe('100500');
      expect(nota.valorTotal).toBe(2816.78);
    });

    it('mantém o zero à esquerda do código e não vira número', () => {
      const linha = nota.linhas[1];
      expect(linha.codigoFornecedor).toBe('0012');
      expect(typeof linha.codigoFornecedor).toBe('string');
    });

    it('quantidade fracionada (2,5 M): mantém o original, marca como não inteira e avisa', () => {
      const linha = nota.linhas[1];
      expect(linha).toMatchObject({
        unidade: 'M',
        quantidade: 2.5,
        quantidadeOriginal: '2.5000',
        quantidadeInteira: false,
        ean: '7891234567895',
        pedido: '10536170',
      });
      expect(nota.avisos).toEqual([
        expect.objectContaining({ codigo: 'QUANTIDADE_FRACIONADA', nItem: 2 }),
      ]);
    });

    it('valor unitário arredondado a centavos, metade para cima (4,999 → 5,00; 3,45 fica)', () => {
      expect(nota.linhas[1].valorUnitario).toBe(3.45);
      expect(nota.linhas[2].valorUnitario).toBe(5);
      expect(nota.linhas[2].quantidade).toBe(10);
      expect(nota.linhas[2].quantidadeInteira).toBe(true);
    });
  });

  describe('avisos (a nota é lida)', () => {
    it('NFe solta, sem protocolo: lê e avisa', () => {
      const nota = lerNfe(fixture('nfe-sem-protocolo.xml'));

      expect(nota.chave).toBe(CHAVE_REAL);
      expect(nota.autorizada).toBe(false);
      expect(nota.avisos.map(a => a.codigo)).toEqual(['SEM_PROTOCOLO']);
    });

    it('cStat diferente de 100/150: lê e avisa, com o motivo', () => {
      const nota = lerNfe(fixture('nfe-nao-autorizada.xml'));

      expect(nota.autorizada).toBe(false);
      expect(nota.avisos).toEqual([
        expect.objectContaining({ codigo: 'NAO_AUTORIZADA' }),
      ]);
      expect(nota.avisos[0].mensagem).toContain('110');
      expect(nota.avisos[0].mensagem).toContain('Uso Denegado');
    });

    it('destinatário fora da lista da empresa: avisa; na lista ou lista vazia: não avisa', () => {
      const xml = fixture('nfe-keyence-1-item.xml');

      expect(
        lerNfe(xml, { cnpjsEmpresa: ['11.111.111/0001-11'] }).avisos.map(
          a => a.codigo,
        ),
      ).toEqual(['DESTINATARIO_FORA_DA_EMPRESA']);
      expect(
        lerNfe(xml, { cnpjsEmpresa: ['88.379.771/0001-82'] }).avisos,
      ).toEqual([]);
      expect(lerNfe(xml, { cnpjsEmpresa: [] }).avisos).toEqual([]);
      expect(lerNfe(xml).avisos).toEqual([]);
    });
  });

  describe('o que é recusado (NfeInvalidaError)', () => {
    const recusa = (xml: string, opcoes = {}) => {
      try {
        lerNfe(xml, opcoes);
      } catch (error) {
        expect(error).toBeInstanceOf(NfeInvalidaError);
        return (error as Error).message;
      }
      throw new Error('devia ter recusado');
    };

    it('texto vazio ou só espaços', () => {
      expect(recusa('')).toBe('O arquivo está vazio.');
      expect(recusa('   \n ')).toBe('O arquivo está vazio.');
    });

    it('acima do limite de KB', () => {
      expect(recusa(fixture('nfe-keyence-1-item.xml'), { limiteKb: 1 })).toBe(
        'O arquivo passa de 1 KB.',
      );
    });

    it('DOCTYPE / ENTITY (porta de XXE)', () => {
      expect(recusa(fixture('nfe-com-doctype.xml'))).toMatch(/DOCTYPE/);
    });

    it('não é XML / malformado', () => {
      expect(recusa('isto não é xml')).toBe('O arquivo não é um XML válido.');
      expect(recusa(fixture('nfe-malformado.xml'))).toBe(
        'O arquivo não é um XML válido.',
      );
    });

    it('raiz desconhecida (outro XML)', () => {
      expect(recusa('<?xml version="1.0"?><pedido><item/></pedido>')).toBe(
        'O arquivo não é uma NF-e.',
      );
    });

    it('modelo diferente de 55 (NFC-e)', () => {
      expect(recusa(fixture('nfe-modelo-65.xml'))).toBe(
        'Só NF-e modelo 55 é aceita.',
      );
    });

    it('nota de homologação (tpAmb 2)', () => {
      expect(recusa(fixture('nfe-homologacao.xml'))).toMatch(/homologação/);
    });

    it('chave com dígito verificador errado', () => {
      expect(recusa(fixture('nfe-chave-dv-errado.xml'))).toBe(
        'Chave de acesso inválida.',
      );
    });

    it('chave do protocolo diferente da do infNFe', () => {
      expect(recusa(fixture('nfe-chave-protocolo-diferente.xml'))).toBe(
        'A chave do protocolo não confere com a da nota.',
      );
    });

    it('nenhum item (det)', () => {
      expect(recusa(fixture('nfe-sem-itens.xml'))).toBe(
        'A nota não tem itens.',
      );
    });

    it('itens acima do limite de linhas', () => {
      expect(recusa(fixture('nfe-3-itens.xml'), { limiteLinhas: 2 })).toBe(
        'A nota passa de 2 itens.',
      );
    });

    it('quantidade ou valor que não são número simples', () => {
      const xml = fixture('nfe-keyence-1-item.xml').replace(
        '<qCom>1.0000</qCom>',
        '<qCom>1,5</qCom>',
      );

      expect(recusa(xml)).toMatch(/Valor inválido/);
    });
  });

  it('digitoVerificadorConfere aceita a chave real e recusa a alterada', () => {
    expect(digitoVerificadorConfere(CHAVE_REAL)).toBe(true);
    expect(digitoVerificadorConfere(CHAVE_REAL.slice(0, 43) + '6')).toBe(false);
  });
});
