import { describe, expect, it } from 'vitest';
import type {
  LinhaGrupoDto,
  ResumoMovimentacoesResponseDto,
  SaldoItemResponseDto,
  SeriePontoDto,
} from '../api/generated';
import {
  agruparPorUnidade,
  entradasSemGrupo,
  filtrarPorSituacao,
  gruposDoGrafico,
  intervaloDoPeriodo,
  linhasDoEstoque,
  pontosDaSerie,
  pontosPorUnidade,
  preencherPeriodos,
  resumoDoEstoque,
  rotuloCompletoDoPeriodo,
  rotuloDoPeriodo,
  segundaDaSemana,
  semPeriodosVaziosNoInicio,
  ticksBonitos,
  totaisDaMedida,
  unidadePadrao,
  unidadesDoResumo,
  unidadesPorItens,
} from './report';

const ponto = (over: Partial<SeriePontoDto>): SeriePontoDto => ({
  periodo: '2026-10-01',
  unidade: 'UN',
  tipo: 'ENTRADA',
  lancamentos: 1,
  quantidade: 10,
  volume: 0,
  ...over,
});

describe('intervaloDoPeriodo', () => {
  const hoje = new Date(2026, 9, 14); // 14/10/2026, local

  it('counts back from today, including today', () => {
    expect(intervaloDoPeriodo('7d', hoje)).toEqual({ de: '2026-10-08' });
    expect(intervaloDoPeriodo('30d', hoje)).toEqual({ de: '2026-09-15' });
    expect(intervaloDoPeriodo('90d', hoje)).toEqual({ de: '2026-07-17' });
  });

  it('"12 meses" starts on day 01 of the month eleven months ago; "tudo" has no start date', () => {
    expect(intervaloDoPeriodo('12m', hoje)).toEqual({ de: '2025-11-01' });
    expect(intervaloDoPeriodo('tudo', hoje)).toEqual({});
  });
});

describe('pontosDaSerie', () => {
  const serie = [
    ponto({
      periodo: '2026-10-01',
      unidade: 'UN',
      tipo: 'ENTRADA',
      lancamentos: 2,
      quantidade: 100,
    }),
    ponto({
      periodo: '2026-10-01',
      unidade: 'CX',
      tipo: 'ENTRADA',
      lancamentos: 1,
      quantidade: 7,
    }),
    ponto({
      periodo: '2026-10-02',
      unidade: 'UN',
      tipo: 'SAIDA',
      lancamentos: 3,
      quantidade: 30,
    }),
  ];

  it('counts lançamentos across units', () => {
    expect(pontosDaSerie(serie, 'lancamentos')).toEqual([
      { periodo: '2026-10-01', entradas: 3, saidas: 0 },
      { periodo: '2026-10-02', entradas: 0, saidas: 3 },
    ]);
  });

  it('sums quantity only inside the chosen unit', () => {
    expect(pontosDaSerie(serie, 'quantidade', 'UN')).toEqual([
      { periodo: '2026-10-01', entradas: 100, saidas: 0 },
      { periodo: '2026-10-02', entradas: 0, saidas: 30 },
    ]);
    expect(pontosDaSerie(serie, 'quantidade', 'CX')).toEqual([
      { periodo: '2026-10-01', entradas: 7, saidas: 0 },
    ]);
  });
});

describe('pontosPorUnidade', () => {
  it('keeps every unit of a date apart, without summing or converting them', () => {
    const serie = [
      ponto({ periodo: '2026-10-01', unidade: 'UN', quantidade: 100 }),
      ponto({ periodo: '2026-10-01', unidade: 'UN', quantidade: 5 }),
      ponto({ periodo: '2026-10-01', unidade: 'CX', quantidade: 7 }),
      ponto({
        periodo: '2026-10-01',
        unidade: 'UN',
        tipo: 'SAIDA',
        quantidade: 30,
      }),
    ];

    expect(pontosPorUnidade(serie)).toEqual([
      {
        periodo: '2026-10-01',
        entradas: [
          { unidade: 'CX', valor: 7 },
          { unidade: 'UN', valor: 105 },
        ],
        saidas: [{ unidade: 'UN', valor: 30 }],
      },
    ]);
  });

  it('creates the date even when it only has a unit other than UN', () => {
    const serie = [
      ponto({ periodo: '2026-10-03', unidade: 'MM', quantidade: 8 }),
      ponto({ periodo: '2026-10-02', unidade: 'UN', quantidade: 1 }),
    ];

    expect(pontosPorUnidade(serie)).toEqual([
      {
        periodo: '2026-10-02',
        entradas: [{ unidade: 'UN', valor: 1 }],
        saidas: [],
      },
      {
        periodo: '2026-10-03',
        entradas: [{ unidade: 'MM', valor: 8 }],
        saidas: [],
      },
    ]);
  });
});

describe('preencherPeriodos', () => {
  it('fills the days without movement with zeros, up to today', () => {
    const preenchido = preencherPeriodos(
      [{ periodo: '2026-10-12', entradas: 5, saidas: 0 }],
      'DIA',
      '2026-10-11',
      new Date(2026, 9, 14),
    );

    expect(preenchido.map(p => p.periodo)).toEqual([
      '2026-10-11',
      '2026-10-12',
      '2026-10-13',
      '2026-10-14',
    ]);
    expect(preenchido[1].entradas).toBe(5);
    expect(preenchido[0]).toEqual({
      periodo: '2026-10-11',
      entradas: 0,
      saidas: 0,
    });
  });

  it('walks month by month across a year boundary', () => {
    const preenchido = preencherPeriodos(
      [],
      'MES',
      '2025-11-01',
      new Date(2026, 1, 20),
    );

    expect(preenchido.map(p => p.periodo)).toEqual([
      '2025-11-01',
      '2025-12-01',
      '2026-01-01',
      '2026-02-01',
    ]);
  });

  it('starts at the first period with data when there is no start date', () => {
    const preenchido = preencherPeriodos(
      [{ periodo: '2026-08-01', entradas: 1, saidas: 0 }],
      'MES',
      undefined,
      new Date(2026, 9, 14),
    );

    expect(preenchido.map(p => p.periodo)).toEqual([
      '2026-08-01',
      '2026-09-01',
      '2026-10-01',
    ]);
  });

  it('is empty when there is nothing and no start date', () => {
    expect(preencherPeriodos([], 'MES', undefined)).toEqual([]);
  });
});

describe('totais e rótulos', () => {
  const resumo = {
    agrupar: 'DIA',
    grupo: 'GERAL',
    porGrupo: [],
    lancamentos: { entradas: 3, saidas: 1 },
    totais: [
      {
        unidade: 'CX',
        entradas: { lancamentos: 1, quantidade: 7, volume: 0 },
        saidas: { lancamentos: 0, quantidade: 0, volume: 0 },
      },
      {
        unidade: 'UN',
        entradas: { lancamentos: 2, quantidade: 150, volume: 2 },
        saidas: { lancamentos: 1, quantidade: 30, volume: 1 },
      },
    ],
    serie: [],
  } as ResumoMovimentacoesResponseDto;

  it('uses the count regardless of unit, and quantity per unit', () => {
    expect(totaisDaMedida(resumo, 'lancamentos')).toEqual({
      entradas: 3,
      saidas: 1,
    });
    expect(totaisDaMedida(resumo, 'quantidade', 'UN')).toEqual({
      entradas: 150,
      saidas: 30,
    });
    expect(unidadesDoResumo(resumo)).toEqual(['CX', 'UN']);
  });

  it('labels days and months in pt-BR', () => {
    expect(rotuloDoPeriodo('2026-10-14', 'DIA')).toBe('14/10');
    expect(rotuloDoPeriodo('2026-10-01', 'MES')).toBe('out/26');
  });
});

describe('ticksBonitos', () => {
  it('rounds the axis to clean numbers that cover the maximum', () => {
    expect(ticksBonitos(0)).toEqual([0, 1]);
    expect(ticksBonitos(7)).toEqual([0, 2, 4, 6, 8]);
    expect(ticksBonitos(150)).toEqual([0, 50, 100, 150]);
    expect(ticksBonitos(1234).at(-1)).toBeGreaterThanOrEqual(1234);
  });

  it('never uses a fractional step for a count', () => {
    expect(ticksBonitos(9, 4, true)).toEqual([0, 5, 10]);
    expect(ticksBonitos(3, 4, true)).toEqual([0, 1, 2, 3]);
    expect(ticksBonitos(9).some(t => !Number.isInteger(t))).toBe(true);
  });
});

describe('gruposDoGrafico', () => {
  const linha = (over: Partial<LinhaGrupoDto>): LinhaGrupoDto => ({
    chave: 'p1',
    rotulo: 'P1 — Linha 1',
    unidade: 'UN',
    tipo: 'ENTRADA',
    lancamentos: 1,
    quantidade: 10,
    volume: 0,
    ...over,
  });

  it('joins entradas and saídas of the same group, biggest first', () => {
    const grupos = gruposDoGrafico(
      [
        linha({ chave: 'p1', rotulo: 'P1', tipo: 'ENTRADA', quantidade: 100 }),
        linha({ chave: 'p1', rotulo: 'P1', tipo: 'SAIDA', quantidade: 30 }),
        linha({ chave: 'p2', rotulo: 'P2', tipo: 'SAIDA', quantidade: 500 }),
      ],
      'quantidade',
      'UN',
    );

    expect(grupos).toEqual([
      { chave: 'p2', rotulo: 'P2', entradas: 0, saidas: 500 },
      { chave: 'p1', rotulo: 'P1', entradas: 100, saidas: 30 },
    ]);
  });

  it('counts lançamentos across units, but quantity only inside the chosen unit', () => {
    const linhas = [
      linha({ unidade: 'UN', lancamentos: 2, quantidade: 100 }),
      linha({ unidade: 'MM', lancamentos: 1, quantidade: 7 }),
    ];

    expect(gruposDoGrafico(linhas, 'lancamentos')[0].entradas).toBe(3);
    expect(gruposDoGrafico(linhas, 'quantidade', 'UN')[0].entradas).toBe(100);
    expect(gruposDoGrafico(linhas, 'quantidade', 'MM')[0].entradas).toBe(7);
  });

  it('keeps the "Sem projeto" bucket as its own group', () => {
    const grupos = gruposDoGrafico(
      [linha({ chave: null, rotulo: 'Sem projeto', quantidade: 5 })],
      'quantidade',
      'UN',
    );

    expect(grupos).toEqual([
      { chave: null, rotulo: 'Sem projeto', entradas: 5, saidas: 0 },
    ]);
  });

  it('folds the smallest groups into "Outros (N)" past the limit, keeping the totals', () => {
    const linhas = Array.from({ length: 12 }, (_, i) =>
      linha({ chave: `p${i}`, rotulo: `P${i}`, quantidade: 100 - i }),
    );

    const grupos = gruposDoGrafico(linhas, 'quantidade', 'UN', 8);

    expect(grupos).toHaveLength(8);
    expect(grupos[7].rotulo).toBe('Outros (5)');
    const total = (lista: { entradas: number }[]) =>
      lista.reduce((s, g) => s + g.entradas, 0);
    expect(total(grupos)).toBe(
      total(gruposDoGrafico(linhas, 'quantidade', 'UN', 99)),
    );
  });

  it('is empty when no row matches the unit', () => {
    expect(
      gruposDoGrafico([linha({ unidade: 'UN' })], 'quantidade', 'MM'),
    ).toEqual([]);
  });
});

describe('semanas (segunda a domingo)', () => {
  it('finds the Monday of any day of the week', () => {
    expect(segundaDaSemana('2026-10-12')).toBe('2026-10-12'); // Monday
    expect(segundaDaSemana('2026-10-14')).toBe('2026-10-12'); // Wednesday
    expect(segundaDaSemana('2026-10-18')).toBe('2026-10-12'); // Sunday
    expect(segundaDaSemana('2026-10-19')).toBe('2026-10-19'); // next Monday
    expect(segundaDaSemana('2026-01-01')).toBe('2025-12-29'); // across the year
  });

  it('fills the empty weeks with zeros, one point per Monday, up to this week', () => {
    const preenchido = preencherPeriodos(
      [{ periodo: '2026-10-05', entradas: 4, saidas: 1 }],
      'SEMANA',
      '2026-09-30', // a Wednesday: the walk starts on that week's Monday
      new Date(2026, 9, 14), // Wednesday of the week of 12/10
    );

    expect(preenchido.map(p => p.periodo)).toEqual([
      '2026-09-28',
      '2026-10-05',
      '2026-10-12',
    ]);
    expect(preenchido[1]).toEqual({
      periodo: '2026-10-05',
      entradas: 4,
      saidas: 1,
    });
    expect(preenchido[0].entradas + preenchido[2].saidas).toBe(0);
  });

  it('labels a week by its Monday and spells out the whole week in the tooltip', () => {
    expect(rotuloDoPeriodo('2026-10-12', 'SEMANA')).toBe('12/10');
    expect(rotuloCompletoDoPeriodo('2026-10-12', 'SEMANA')).toBe(
      'Semana de 12/10/2026 a 18/10/2026',
    );
    expect(rotuloCompletoDoPeriodo('2026-12-28', 'SEMANA')).toBe(
      'Semana de 28/12/2026 a 03/01/2027',
    );
  });
});

const saldo = (over: Partial<SaldoItemResponseDto>): SaldoItemResponseDto => ({
  id: 1,
  codigo: 'A-1',
  descricao: 'Produto A',
  categoria: { id: 1, nome: 'Cat' },
  unidade: 'UN',
  quantidade: 10,
  estoqueMinimo: null,
  abaixoDoMinimo: false,
  valorUnitario: null,
  valorTotal: null,
  ...over,
});

describe('unidades: seções, ordem e unidade padrão', () => {
  const itens = [
    { id: 1, unidade: 'UN' },
    { id: 2, unidade: 'MM' },
    { id: 3, unidade: 'UN' },
    { id: 4, unidade: 'CX' },
    { id: 5, unidade: 'UN' },
    { id: 6, unidade: 'MM' },
  ];

  it('agruparPorUnidade splits the rows by unit, the unit with most rows first, keeping the row order', () => {
    const grupos = agruparPorUnidade(itens);

    expect(grupos.map(g => g.unidade)).toEqual(['UN', 'MM', 'CX']);
    expect(grupos[0].linhas.map(l => l.id)).toEqual([1, 3, 5]);
    expect(grupos[1].linhas.map(l => l.id)).toEqual([2, 6]);
    expect(grupos[2].linhas.map(l => l.id)).toEqual([4]);
  });

  it('agruparPorUnidade breaks ties alphabetically and never mixes units', () => {
    const grupos = agruparPorUnidade([
      { unidade: 'KG' },
      { unidade: 'CX' },
      { unidade: 'KG' },
      { unidade: 'CX' },
    ]);

    expect(grupos.map(g => g.unidade)).toEqual(['CX', 'KG']);
    expect(
      grupos.every(g => g.linhas.every(l => l.unidade === g.unidade)),
    ).toBe(true);
    expect(agruparPorUnidade([])).toEqual([]);
  });

  it('unidadesPorItens lists the units by number of items, most first', () => {
    expect(unidadesPorItens(itens)).toEqual(['UN', 'MM', 'CX']);
    expect(unidadesPorItens([])).toEqual([]);
  });

  it('unidadePadrao picks the unit with the most items among the available ones', () => {
    expect(unidadePadrao(['CX', 'MM', 'UN'], ['UN', 'MM', 'CX'])).toBe('UN');
    // UN has the most items but had no movements: the next one that is available.
    expect(unidadePadrao(['CX', 'MM'], ['UN', 'MM', 'CX'])).toBe('MM');
  });

  it('unidadePadrao falls back to the first available unit without item information, and to nothing', () => {
    expect(unidadePadrao(['CX', 'MM'], [])).toBe('CX');
    expect(unidadePadrao(['CX'], ['UN'])).toBe('CX');
    expect(unidadePadrao([], ['UN'])).toBeUndefined();
  });
});

describe('estoque atual: situação, ordem e contagens', () => {
  const estoque = [
    saldo({ id: 1, codigo: 'B-2', quantidade: 6 }),
    saldo({ id: 2, codigo: 'Z-9', quantidade: 0 }),
    saldo({ id: 3, codigo: 'A-1', quantidade: 3, estoqueMinimo: 10 }),
    saldo({ id: 4, codigo: 'C-3', quantidade: 0, estoqueMinimo: 5 }),
    saldo({
      id: 5,
      codigo: 'K-5',
      quantidade: 2,
      unidade: 'KG',
      estoqueMinimo: 2,
    }),
    saldo({ id: 6, codigo: 'A-0', quantidade: 6 }),
  ];

  it('puts the ran-out products first, then the smallest balance, ties by code', () => {
    expect(linhasDoEstoque(estoque).map(l => l.codigo)).toEqual([
      'C-3',
      'Z-9',
      'K-5',
      'A-1',
      'A-0',
      'B-2',
    ]);
  });

  it('classifies "Zerado" before "Abaixo do mínimo", and a balance equal to the minimum is normal', () => {
    const porCodigo = Object.fromEntries(
      linhasDoEstoque(estoque).map(l => [l.codigo, l]),
    );

    expect(porCodigo['Z-9']).toMatchObject({
      situacao: 'ZERADO',
      zerado: true,
    });
    // Ran out AND has a minimum: the alert is active, the badge says "Zerado".
    expect(porCodigo['C-3']).toMatchObject({
      situacao: 'ZERADO',
      zerado: true,
      abaixoDoMinimo: true,
    });
    expect(porCodigo['A-1']).toMatchObject({ situacao: 'ABAIXO' });
    expect(porCodigo['K-5']).toMatchObject({
      situacao: 'NORMAL',
      abaixoDoMinimo: false,
    });
    // No minimum defined: never "abaixo".
    expect(porCodigo['B-2']).toMatchObject({
      situacao: 'NORMAL',
      minimo: null,
    });
  });

  it('filters by the quick chips (Abaixo e Zerados podem dividir um produto)', () => {
    const linhas = linhasDoEstoque(estoque);
    const codigos = (f: Parameters<typeof filtrarPorSituacao>[1]) =>
      filtrarPorSituacao(linhas, f).map(l => l.codigo);

    expect(codigos('TODOS')).toHaveLength(6);
    expect(codigos('ABAIXO')).toEqual(['C-3', 'A-1']);
    expect(codigos('ZERADOS')).toEqual(['C-3', 'Z-9']);
    expect(codigos('NORMAIS')).toEqual(['K-5', 'A-0', 'B-2']);
  });

  it('counts the indicators and the products per unit, never summing units', () => {
    expect(resumoDoEstoque(linhasDoEstoque(estoque))).toEqual({
      total: 6,
      abaixo: 2,
      zerados: 2,
      normais: 3,
      porUnidade: [
        { unidade: 'UN', produtos: 5 },
        { unidade: 'KG', produtos: 1 },
      ],
    });
    expect(resumoDoEstoque([])).toMatchObject({ total: 0, porUnidade: [] });
  });
});

describe('semPeriodosVaziosNoInicio', () => {
  const p = (periodo: string, entradas = 0, saidas = 0) => ({
    periodo,
    entradas,
    saidas,
  });

  it('drops only the empty periods at the start: the middle and the end keep their zeros', () => {
    const pontos = semPeriodosVaziosNoInicio([
      p('2026-08-01'),
      p('2026-09-01'),
      p('2026-10-01', 5),
      p('2026-11-01'),
      p('2026-12-01', 0, 2),
      p('2027-01-01'),
    ]);

    expect(pontos.map(x => x.periodo)).toEqual([
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
    ]);
  });

  it('is empty when nothing moved', () => {
    expect(
      semPeriodosVaziosNoInicio([p('2026-08-01'), p('2026-09-01')]),
    ).toEqual([]);
    expect(semPeriodosVaziosNoInicio([])).toEqual([]);
  });
});

describe('entradasSemGrupo', () => {
  const linha = (over: Partial<LinhaGrupoDto>): LinhaGrupoDto => ({
    chave: 'Oficina',
    rotulo: 'Oficina',
    tipo: 'ENTRADA',
    unidade: 'UN',
    lancamentos: 1,
    quantidade: 10,
    volume: 0,
    ...over,
  });

  it('adds the entradas of the unit and the share with no localização/projeto', () => {
    const resultado = entradasSemGrupo(
      [
        linha({ chave: null, rotulo: 'Sem localização', quantidade: 220 }),
        linha({ quantidade: 62 }),
        linha({ chave: 'Lab', quantidade: 42 }),
        // saídas, and other units, are not entradas of this unit
        linha({ chave: null, tipo: 'SAIDA', quantidade: 99 }),
        linha({ chave: null, unidade: 'KG', quantidade: 7 }),
      ],
      'UN',
    );

    expect(resultado).toEqual({ sem: 220, total: 324 });
  });

  it('is zero when there are no entradas', () => {
    expect(entradasSemGrupo([], 'UN')).toEqual({ sem: 0, total: 0 });
  });
});
