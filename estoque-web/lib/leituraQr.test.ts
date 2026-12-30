import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/apiError';
import {
  falhaIncerta,
  interpretarQr,
  localDoCodigo,
  quantidadeDaLinha,
  situacaoDaLinha,
  somarLeitura,
} from './leituraQr';
import type { LinhaLida } from './leituraQr';

const no = (
  id: number,
  nome: string,
  extra: Record<string, unknown> = {},
  filhos: unknown[] = [],
) =>
  ({
    id,
    nome,
    caminho: nome,
    codigo: `END-${id}`,
    ativo: true,
    sistema: false,
    paiId: null,
    tipoId: null,
    tipoNome: null,
    descricao: null,
    usos: { itens: 0, movimentacoes: 0 },
    temFilhosAtivos: filhos.length > 0,
    filhos,
    ...extra,
  }) as never;

const endereco = (id: number, quantidade: number) =>
  ({
    localizacaoId: id,
    codigo: `END-${id}`,
    nome: `L${id}`,
    caminho: `Local ${id}`,
    sistema: false,
    quantidade,
    volume: 0,
  }) as never;

const item = (extra: Record<string, unknown> = {}) =>
  ({
    id: 1,
    codigo: 'RES-1',
    descricao: 'Resistor',
    unidade: 'UN',
    unidadeFracionavel: false,
    np: null,
    status: 'DISPONIVEL',
    ...extra,
  }) as never;

const linha = (extra: Partial<LinhaLida> = {}): LinhaLida => ({
  chave: 'item-1',
  item: item(),
  quantidade: '1',
  enderecos: [endereco(10, 5)],
  localizacaoId: null,
  chaveIdempotencia: 'k',
  ...extra,
});

describe('interpretarQr', () => {
  it('reconhece o QR do local e o do item', () => {
    expect(interpretarQr('END:GAV-3')).toEqual({ tipo: 'local', codigo: 'GAV-3' });
    expect(interpretarQr('ITM:77')).toEqual({ tipo: 'item', id: 77 });
  });

  it('aceita minúsculas (Caps Lock do leitor) e espaços em volta', () => {
    expect(interpretarQr('  end:gav-3 ')).toEqual({ tipo: 'local', codigo: 'GAV-3' });
    expect(interpretarQr('itm:5')).toEqual({ tipo: 'item', id: 5 });
  });

  it('leitor em teclado US num Windows ABNT2: aceita Ç, ç e ; no lugar do ":"', () => {
    expect(interpretarQr('ENDÇGAV-3')).toEqual({ tipo: 'local', codigo: 'GAV-3' });
    expect(interpretarQr('endçgav-3')).toEqual({ tipo: 'local', codigo: 'GAV-3' });
    expect(interpretarQr('ITM;77')).toEqual({ tipo: 'item', id: 77 });
    expect(interpretarQr('itmç5')).toEqual({ tipo: 'item', id: 5 });
  });

  it('o que não é etiqueta deste estoque é desconhecido', () => {
    for (const texto of ['ITM:abc', 'ITM:0', 'ITM:-3', 'END:', 'http://x.com', '', '7891000100103']) {
      expect(interpretarQr(texto).tipo).toBe('desconhecido');
    }
  });
});

describe('localDoCodigo', () => {
  const raizes = [
    no(1, 'Armário A', {}, [no(2, 'Gaveta 3', { paiId: 1 }), no(4, 'Gaveta velha', { paiId: 1, ativo: false })]),
    no(5, 'Sala 7', { ativo: false }),
  ];

  it('acha o local do fim da árvore pelo código', () => {
    const achado = localDoCodigo(raizes, 'END-2');
    expect('local' in achado && achado.local.id).toBe(2);
  });

  it('recusa local com outros dentro, inativo e inexistente, dizendo o porquê', () => {
    expect(localDoCodigo(raizes, 'END-1')).toEqual({
      erro: 'Armário A tem outros locais dentro: leia o QR do local do fim da árvore.',
    });
    expect(localDoCodigo(raizes, 'END-5')).toEqual({ erro: 'Sala 7 está inativo.' });
    expect(localDoCodigo(raizes, 'END-99')).toEqual({ erro: 'Local não encontrado: END-99.' });
  });
});

describe('somarLeitura', () => {
  it('item novo entra com 1; o mesmo item lido de novo soma 1', () => {
    const primeira = somarLeitura([], linha());
    expect(primeira.linhas).toHaveLength(1);
    expect(primeira.linhas[0].quantidade).toBe('1');
    const segunda = somarLeitura(primeira.linhas, linha());
    expect(segunda.linhas).toHaveLength(1);
    expect(segunda.linhas[0].quantidade).toBe('2');
  });

  it('item com patrimônio (NP) é unidade única: não soma', () => {
    const comNp = linha({ item: item({ np: '123' }) });
    const depois = somarLeitura(somarLeitura([], comNp).linhas, comNp);
    expect(depois.linhas[0].quantidade).toBe('1');
    expect(depois.aviso).toMatch(/patrimônio/);
  });

  it('linha com envio incerto fica congelada: a releitura não soma e avisa', () => {
    const incerta = linha({ envioIncerto: { tipo: 'ENTRADA', dto: { itemId: 1, quantidade: 1 } as never } });
    const depois = somarLeitura([incerta], linha());
    expect(depois.linhas).toEqual([incerta]);
    expect(depois.aviso).toMatch(/envio incerto/);
  });

  it('soma em fração usa vírgula', () => {
    const frac = linha({ item: item({ unidadeFracionavel: true }), quantidade: '1,5' });
    const depois = somarLeitura([frac], linha({ item: item({ unidadeFracionavel: true }) }));
    expect(depois.linhas[0].quantidade).toBe('2,5');
  });
});

describe('quantidadeDaLinha', () => {
  it('só inteiro em unidade inteira, maior que zero', () => {
    expect(quantidadeDaLinha(linha({ quantidade: '2' }))).toEqual({ valor: 2 });
    expect(quantidadeDaLinha(linha({ quantidade: '1,5' })).erro).toMatch(/inteiro/);
    expect(quantidadeDaLinha(linha({ quantidade: '0' })).erro).toMatch(/maior que zero/);
    expect(quantidadeDaLinha(linha({ quantidade: '' })).erro).toMatch(/maior que zero/);
  });

  it('NP é sempre 1', () => {
    expect(quantidadeDaLinha(linha({ item: item({ np: '9' }), quantidade: '3' })).erro).toMatch(/patrimônio/);
  });
});

describe('situacaoDaLinha', () => {
  const ctx = { contextoId: null, origemId: null };

  it('Transferência: a origem precisa ter saldo e a quantidade não passa dele', () => {
    expect(situacaoDaLinha('TRANSFERENCIA', linha(), { ...ctx, origemId: 10 })).toMatchObject({
      localizacaoId: 10,
      pendente: false,
      disponivel: 5,
    });
    expect(situacaoDaLinha('TRANSFERENCIA', linha({ quantidade: '6' }), { ...ctx, origemId: 10 }).erro).toMatch(
      /disponível 5/,
    );
    expect(situacaoDaLinha('TRANSFERENCIA', linha(), { ...ctx, origemId: 99 }).erro).toMatch(/não tem saldo/);
  });

  it('Transferência sem origem: a linha não fica pendente (o campo De resolve, não a linha)', () => {
    const varios = linha({ enderecos: [endereco(10, 5), endereco(11, 3)] });
    expect(situacaoDaLinha('TRANSFERENCIA', varios, ctx)).toMatchObject({ localizacaoId: null, pendente: false });
  });

  it('Saída: usa o local de contexto se o item tem saldo nele', () => {
    const l = linha({ enderecos: [endereco(10, 5), endereco(11, 3)] });
    expect(situacaoDaLinha('SAIDA', l, { ...ctx, contextoId: 11 })).toMatchObject({ localizacaoId: 11, pendente: false });
  });

  it('Saída: um endereço só é usado sem perguntar; vários sem contexto ficam pendentes', () => {
    expect(situacaoDaLinha('SAIDA', linha(), ctx)).toMatchObject({ localizacaoId: 10, pendente: false });
    const varios = linha({ enderecos: [endereco(10, 5), endereco(11, 3)] });
    expect(situacaoDaLinha('SAIDA', varios, ctx)).toMatchObject({ pendente: true });
    expect(situacaoDaLinha('SAIDA', varios, { ...ctx, contextoId: 99 })).toMatchObject({ pendente: true });
  });

  it('Saída: a escolha explícita da linha resolve a pendência, e a quantidade respeita o saldo dele', () => {
    const varios = linha({ enderecos: [endereco(10, 5), endereco(11, 3)], localizacaoId: 11, quantidade: '4' });
    const s = situacaoDaLinha('SAIDA', varios, ctx);
    expect(s.pendente).toBe(false);
    expect(s.erro).toMatch(/disponível 3/);
  });

  it('Saída de item sem saldo em nenhum endereço é erro', () => {
    expect(situacaoDaLinha('SAIDA', linha({ enderecos: [] }), ctx).erro).toMatch(/sem saldo/);
  });

  it('Entrada: vai para o local de contexto; sem ele, avisa onde o servidor vai pôr', () => {
    expect(situacaoDaLinha('ENTRADA', linha(), { ...ctx, contextoId: 11 })).toMatchObject({ localizacaoId: 11 });
    expect(situacaoDaLinha('ENTRADA', linha({ enderecos: [] }), ctx).aviso).toMatch(/Sem endereço/);
    expect(situacaoDaLinha('ENTRADA', linha(), ctx)).toMatchObject({ localizacaoId: null, pendente: false });
  });
});

describe('falhaIncerta', () => {
  it('rede, 5xx e 409 CHAVE_IDEMPOTENCIA_REUTILIZADA: algo pode ter sido salvo (mantém a chave)', () => {
    expect(falhaIncerta(new ApiError('rede', 0))).toBe(true);
    expect(falhaIncerta(new ApiError('erro', 500))).toBe(true);
    expect(falhaIncerta(new ApiError('erro', 503))).toBe(true);
    expect(falhaIncerta(new ApiError('já usada', 409, 'CHAVE_IDEMPOTENCIA_REUTILIZADA'))).toBe(true);
    expect(falhaIncerta(new TypeError('Failed to fetch'))).toBe(true);
  });

  it('recusa definitiva (4xx, inclusive 409 de saldo): nada foi salvo', () => {
    for (const [status, code] of [
      [400, 'X'],
      [403, 'X'],
      [404, 'X'],
      [409, 'SALDO_INSUFICIENTE'],
      [422, 'ENDERECO_OBRIGATORIO'],
    ] as const) {
      expect(falhaIncerta(new ApiError('recusado', status, code))).toBe(false);
    }
  });
});
