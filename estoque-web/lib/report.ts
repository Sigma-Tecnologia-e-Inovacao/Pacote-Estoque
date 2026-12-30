import type {
  AgrupamentoResumo,
  LinhaGrupoDto,
  ResumoMovimentacoesResponseDto,
  SaldoItemResponseDto,
  SeriePontoDto,
} from '../api/generated';

/** Periods the report offers. How they are cut (day, week, month) is a separate choice. */
export type Periodo = '7d' | '30d' | '90d' | '12m' | 'tudo';

export const PERIODOS: { value: Periodo; label: string }[] = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
  { value: '12m', label: '12 meses' },
  { value: 'tudo', label: 'Tudo' },
];

/** What the chart measures: how many lançamentos, or how much quantity. */
export type Medida = 'lancamentos' | 'quantidade';

export interface PontoGrafico {
  /** First day of the bucket, `YYYY-MM-DD`. */
  periodo: string;
  entradas: number;
  saidas: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` of a date in the browser's local time. */
export function formatYmd(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The API start date (`de`) of a period, counting back from today. No `de` means all time. */
export function intervaloDoPeriodo(
  periodo: Periodo,
  hoje: Date = new Date(),
): { de?: string } {
  const diasAtras = (dias: number) =>
    formatYmd(
      new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias),
    );
  switch (periodo) {
    case '7d':
      return { de: diasAtras(6) };
    case '30d':
      return { de: diasAtras(29) };
    case '90d':
      return { de: diasAtras(89) };
    case '12m':
      return {
        de: formatYmd(new Date(hoje.getFullYear(), hoje.getMonth() - 11, 1)),
      };
    default:
      return {};
  }
}

/** Units that appear in the summary, alphabetically. */
export function unidadesDoResumo(resumo: ResumoMovimentacoesResponseDto) {
  return resumo.totais.map(total => total.unidade);
}

/** The two totals the headline compares, for the chosen measure (and unit). */
export function totaisDaMedida(
  resumo: ResumoMovimentacoesResponseDto,
  medida: Medida,
  unidade?: string,
): { entradas: number; saidas: number } {
  if (medida === 'lancamentos') {
    return resumo.lancamentos;
  }
  const total = resumo.totais.find(item => item.unidade === unidade);
  return {
    entradas: total?.entradas.quantidade ?? 0,
    saidas: total?.saidas.quantidade ?? 0,
  };
}

/** Collapses the series (period × unit × tipo) into one point per period. */
export function pontosDaSerie(
  serie: SeriePontoDto[],
  medida: Medida,
  unidade?: string,
): PontoGrafico[] {
  const porPeriodo = new Map<string, PontoGrafico>();
  for (const linha of serie) {
    if (medida === 'quantidade' && linha.unidade !== unidade) {
      continue;
    }
    const ponto = porPeriodo.get(linha.periodo) ?? {
      periodo: linha.periodo,
      entradas: 0,
      saidas: 0,
    };
    const valor =
      medida === 'lancamentos' ? linha.lancamentos : linha.quantidade;
    if (linha.tipo === 'ENTRADA') {
      ponto.entradas = round3(ponto.entradas + valor);
    } else {
      ponto.saidas = round3(ponto.saidas + valor);
    }
    porPeriodo.set(linha.periodo, ponto);
  }
  return [...porPeriodo.values()].sort((a, b) =>
    a.periodo.localeCompare(b.periodo),
  );
}

const round3 = (valor: number) => Math.round(valor * 1000) / 1000;

/** A quantity in one unit (units are never summed with each other). */
export interface QuantidadeDaUnidade {
  unidade: string;
  valor: number;
}

/** One date of the table, with the quantity of each unit that moved on it. */
export interface PontoPorUnidade {
  /** `YYYY-MM-DD`. */
  periodo: string;
  entradas: QuantidadeDaUnidade[];
  saidas: QuantidadeDaUnidade[];
}

/**
 * One point per period with the quantities split BY UNIT, for the table: it
 * counts the movements of every unit (nothing is converted or summed across
 * units), so a day that only has a unit other than UN still exists, and its
 * quantities show up under the right unit. Units come in alphabetical order.
 */
export function pontosPorUnidade(serie: SeriePontoDto[]): PontoPorUnidade[] {
  const porPeriodo = new Map<string, PontoPorUnidade>();
  for (const linha of serie) {
    const ponto = porPeriodo.get(linha.periodo) ?? {
      periodo: linha.periodo,
      entradas: [],
      saidas: [],
    };
    porPeriodo.set(linha.periodo, ponto);
    const lista = linha.tipo === 'ENTRADA' ? ponto.entradas : ponto.saidas;
    const atual = lista.find(item => item.unidade === linha.unidade);
    if (atual) {
      atual.valor = round3(atual.valor + linha.quantidade);
    } else {
      lista.push({ unidade: linha.unidade, valor: round3(linha.quantidade) });
    }
  }
  const porNome = (a: QuantidadeDaUnidade, b: QuantidadeDaUnidade) =>
    a.unidade.localeCompare(b.unidade, 'pt-BR');
  for (const ponto of porPeriodo.values()) {
    ponto.entradas.sort(porNome);
    ponto.saidas.sort(porNome);
  }
  return [...porPeriodo.values()].sort((a, b) =>
    a.periodo.localeCompare(b.periodo),
  );
}

const parseYmd = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return { y, m, d };
};

const DIA_MS = 24 * 60 * 60 * 1000;

/** The Monday (`YYYY-MM-DD`) of the week a day belongs to; weeks run Monday to Sunday. */
export function segundaDaSemana(ymd: string): string {
  const { y, m, d } = parseYmd(ymd);
  const utc = Date.UTC(y, m - 1, d);
  const desdeSegunda = (new Date(utc).getUTCDay() + 6) % 7;
  return isoUtc(utc - desdeSegunda * DIA_MS);
}

const isoUtc = (ms: number) => {
  const data = new Date(ms);
  return `${data.getUTCFullYear()}-${pad(data.getUTCMonth() + 1)}-${pad(data.getUTCDate())}`;
};

/**
 * Fills the periods without movement with zeros, so the time axis is
 * continuous: a gap in the data is "nothing happened", not a missing bar.
 * Runs from `de` (or the first period with data) up to the period of `ate`.
 * A week starts on Monday, as the API cuts it.
 */
export function preencherPeriodos(
  pontos: PontoGrafico[],
  agrupar: AgrupamentoResumo,
  de: string | undefined,
  ate: Date = new Date(),
): PontoGrafico[] {
  const inicio = de ?? pontos[0]?.periodo;
  if (!inicio) {
    return [];
  }
  const existentes = new Map(pontos.map(ponto => [ponto.periodo, ponto]));
  const { y, m, d } = parseYmd(
    agrupar === 'SEMANA' ? segundaDaSemana(inicio) : inicio,
  );
  const hoje = Date.UTC(ate.getFullYear(), ate.getMonth(), ate.getDate());
  const fim =
    agrupar === 'MES'
      ? Date.UTC(ate.getFullYear(), ate.getMonth(), 1)
      : agrupar === 'SEMANA'
        ? Date.parse(`${segundaDaSemana(isoUtc(hoje))}T00:00:00Z`)
        : hoje;

  const resultado: PontoGrafico[] = [];
  // For months the walk always starts on day 01 (the API labels months that way).
  let cursor = Date.UTC(y, m - 1, agrupar === 'MES' ? 1 : d);
  while (cursor <= fim) {
    const chave = isoUtc(cursor);
    resultado.push(
      existentes.get(chave) ?? { periodo: chave, entradas: 0, saidas: 0 },
    );
    const data = new Date(cursor);
    cursor =
      agrupar === 'MES'
        ? Date.UTC(data.getUTCFullYear(), data.getUTCMonth() + 1, 1)
        : cursor + (agrupar === 'SEMANA' ? 7 : 1) * DIA_MS;
  }
  return resultado;
}

const MESES = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

/** "14/10" for a day (or the Monday of a week), "out/26" for a month. */
export function rotuloDoPeriodo(periodo: string, agrupar: AgrupamentoResumo) {
  const { y, m, d } = parseYmd(periodo);
  return agrupar === 'MES'
    ? `${MESES[m - 1]}/${String(y).slice(2)}`
    : `${pad(d)}/${pad(m)}`;
}

/**
 * "14/10/2026" for a day, "Semana de 12/10/2026 a 18/10/2026" for a week,
 * "outubro de 2026" for a month — for the tooltip and the table.
 */
export function rotuloCompletoDoPeriodo(
  periodo: string,
  agrupar: AgrupamentoResumo,
) {
  const { y, m, d } = parseYmd(periodo);
  if (agrupar === 'MES') {
    return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });
  }
  if (agrupar === 'SEMANA') {
    const fim = parseYmd(isoUtc(Date.UTC(y, m - 1, d) + 6 * DIA_MS));
    return `Semana de ${pad(d)}/${pad(m)}/${y} a ${pad(fim.d)}/${pad(fim.m)}/${fim.y}`;
  }
  return `${pad(d)}/${pad(m)}/${y}`;
}

/**
 * Round axis ticks (0, 5, 10...) up to a "nice" maximum that covers `max`.
 * With `inteiro` the step is never below 1, so a count is never labeled 2,5.
 */
export function ticksBonitos(max: number, alvo = 4, inteiro = false): number[] {
  if (max <= 0) {
    return [0, 1];
  }
  const bruto = Math.max(max / alvo, inteiro ? 1 : 0);
  const magnitude = 10 ** Math.floor(Math.log10(bruto));
  const fatores = inteiro ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  const passo =
    fatores.map(f => f * magnitude).find(p => p >= bruto) ?? 10 * magnitude;
  const ticks: number[] = [];
  for (let v = 0; v < max + passo; v += passo) {
    ticks.push(round3(v));
    if (v >= max) break;
  }
  return ticks;
}

/** One bar group of the "by projeto / by localização" chart. */
export interface GrupoGrafico {
  /** Projeto id or localização name; null is "Sem projeto" / "Sem localização". */
  chave: string | null;
  rotulo: string;
  entradas: number;
  saidas: number;
}

/**
 * Collapses the per-group rows (group × unit × tipo) into one row per group for
 * the chosen measure and unit, biggest first. When there are more than `limite`
 * groups, the smallest ones are folded into a single "Outros (N)" bar — their
 * values are summed, which is valid because it is the same measure and unit.
 */
export function gruposDoGrafico(
  linhas: LinhaGrupoDto[],
  medida: Medida,
  unidade?: string,
  limite = 8,
): GrupoGrafico[] {
  const porChave = new Map<string, GrupoGrafico>();
  for (const linha of linhas) {
    if (medida === 'quantidade' && linha.unidade !== unidade) {
      continue;
    }
    const chave = linha.chave ?? '__sem__';
    const grupo = porChave.get(chave) ?? {
      chave: linha.chave,
      rotulo: linha.rotulo,
      entradas: 0,
      saidas: 0,
    };
    const valor =
      medida === 'lancamentos' ? linha.lancamentos : linha.quantidade;
    if (linha.tipo === 'ENTRADA') {
      grupo.entradas = round3(grupo.entradas + valor);
    } else {
      grupo.saidas = round3(grupo.saidas + valor);
    }
    porChave.set(chave, grupo);
  }

  const ordenados = [...porChave.values()].sort(
    (a, b) =>
      b.entradas + b.saidas - (a.entradas + a.saidas) ||
      a.rotulo.localeCompare(b.rotulo, 'pt-BR'),
  );
  if (ordenados.length <= limite) {
    return ordenados;
  }
  const topo = ordenados.slice(0, limite - 1);
  const resto = ordenados.slice(limite - 1);
  return [
    ...topo,
    {
      chave: '__outros__',
      rotulo: `Outros (${resto.length})`,
      entradas: round3(resto.reduce((soma, g) => soma + g.entradas, 0)),
      saidas: round3(resto.reduce((soma, g) => soma + g.saidas, 0)),
    },
  ];
}

/** Rows of one unit of measure. Quantities are never added or compared across units. */
export interface GrupoDeUnidade<T> {
  unidade: string;
  linhas: T[];
}

/**
 * Splits rows by unit of measure: the unit with the most rows first, then
 * alphabetically. Inside each group the rows keep their order. Each group
 * gets its own chart and its own scale.
 */
export function agruparPorUnidade<T extends { unidade: string }>(
  linhas: readonly T[],
): GrupoDeUnidade<T>[] {
  const porUnidade = new Map<string, T[]>();
  for (const linha of linhas) {
    const grupo = porUnidade.get(linha.unidade);
    if (grupo) {
      grupo.push(linha);
    } else {
      porUnidade.set(linha.unidade, [linha]);
    }
  }
  return [...porUnidade.entries()]
    .map(([unidade, grupo]) => ({ unidade, linhas: grupo }))
    .sort(
      (a, b) =>
        b.linhas.length - a.linhas.length ||
        a.unidade.localeCompare(b.unidade, 'pt-BR'),
    );
}

/** The units in use, the one with the most items first (ties alphabetically). */
export function unidadesPorItens(
  itens: readonly { unidade: string }[],
): string[] {
  return agruparPorUnidade(itens).map(grupo => grupo.unidade);
}

/**
 * The unit a unit selector starts on: the one with the most items among those
 * available (units are never converted). Without that information, the first.
 */
export function unidadePadrao(
  disponiveis: readonly string[],
  porItens: readonly string[],
): string | undefined {
  return (
    porItens.find(unidade => disponiveis.includes(unidade)) ?? disponiveis[0]
  );
}

/** The state of a product's stock, as the "Estoque atual" table shows it. */
export type Situacao = 'ZERADO' | 'ABAIXO' | 'NORMAL';

/** The quick filters over the table; "Abaixo do mínimo" and "Zerados" can share a product. */
export type FiltroSituacao = 'TODOS' | 'ABAIXO' | 'ZERADOS' | 'NORMAIS';

/** One row of the "Estoque atual" table. */
export interface LinhaSituacao {
  id: number;
  codigo: string;
  descricao: string;
  unidade: string;
  saldo: number;
  minimo: number | null;
  /** Balance is zero (or less): the product ran out. */
  zerado: boolean;
  /** A minimum was DEFINED and the balance is strictly below it (the rule that raises the alert). */
  abaixoDoMinimo: boolean;
  /** What the badge says: "Zerado" wins over "Abaixo do mínimo". */
  situacao: Situacao;
}

/**
 * The rows of the stock table: ran-out products first, then the smallest
 * balance, ties by code. Numbers of different units are only ordered here,
 * never added.
 */
export function linhasDoEstoque(
  saldos: SaldoItemResponseDto[],
): LinhaSituacao[] {
  return saldos
    .map<LinhaSituacao>(item => {
      const zerado = item.quantidade <= 0;
      const abaixoDoMinimo =
        item.estoqueMinimo !== null && item.quantidade < item.estoqueMinimo;
      return {
        id: item.id,
        codigo: item.codigo,
        descricao: item.descricao,
        unidade: item.unidade,
        saldo: item.quantidade,
        minimo: item.estoqueMinimo,
        zerado,
        abaixoDoMinimo,
        situacao: zerado ? 'ZERADO' : abaixoDoMinimo ? 'ABAIXO' : 'NORMAL',
      };
    })
    .sort(
      (a, b) =>
        Number(b.zerado) - Number(a.zerado) ||
        a.saldo - b.saldo ||
        a.codigo.localeCompare(b.codigo, 'pt-BR'),
    );
}

/** What the badge of a situation says (also the text written to the exported file). */
export const TEXTO_DA_SITUACAO: Record<Situacao, string> = {
  ZERADO: 'Zerado',
  ABAIXO: 'Abaixo do mínimo',
  NORMAL: 'Normal',
};

/** The rows that a quick filter keeps. */
export function filtrarPorSituacao(
  linhas: LinhaSituacao[],
  filtro: FiltroSituacao,
): LinhaSituacao[] {
  switch (filtro) {
    case 'ABAIXO':
      return linhas.filter(linha => linha.abaixoDoMinimo);
    case 'ZERADOS':
      return linhas.filter(linha => linha.zerado);
    case 'NORMAIS':
      return linhas.filter(linha => !linha.zerado && !linha.abaixoDoMinimo);
    default:
      return linhas;
  }
}

/** The counts of the indicators and of the quick filters. */
export interface ResumoDoEstoque {
  total: number;
  abaixo: number;
  zerados: number;
  normais: number;
  /** Products per unit, the unit with the most products first. */
  porUnidade: { unidade: string; produtos: number }[];
}

export function resumoDoEstoque(linhas: LinhaSituacao[]): ResumoDoEstoque {
  return {
    total: linhas.length,
    abaixo: filtrarPorSituacao(linhas, 'ABAIXO').length,
    zerados: filtrarPorSituacao(linhas, 'ZERADOS').length,
    normais: filtrarPorSituacao(linhas, 'NORMAIS').length,
    porUnidade: agruparPorUnidade(linhas).map(grupo => ({
      unidade: grupo.unidade,
      produtos: grupo.linhas.length,
    })),
  };
}

/** Drops the periods with no movement at the START of the range (the middle and the end keep their zeros). */
export function semPeriodosVaziosNoInicio(
  pontos: PontoGrafico[],
): PontoGrafico[] {
  const primeiro = pontos.findIndex(ponto => ponto.entradas + ponto.saidas > 0);
  return primeiro < 0 ? [] : pontos.slice(primeiro);
}

/** How much of the entradas (in one unit) has no projeto or no localização. */
export function entradasSemGrupo(
  linhas: LinhaGrupoDto[],
  unidade?: string,
): { sem: number; total: number } {
  let sem = 0;
  let total = 0;
  for (const linha of linhas) {
    if (linha.tipo !== 'ENTRADA' || linha.unidade !== unidade) {
      continue;
    }
    total = round3(total + linha.quantidade);
    if (linha.chave === null) {
      sem = round3(sem + linha.quantidade);
    }
  }
  return { sem, total };
}
