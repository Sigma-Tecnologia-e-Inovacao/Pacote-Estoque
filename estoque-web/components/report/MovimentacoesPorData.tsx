import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  InlineBanner,
  Input,
  MultiSelectPopover,
  Pagination,
} from 'br-inova-design-system';
import { DataTable } from '../DataTable';
import { callApi, errorMessage } from '../../api/apiError';
import { movimentacoesApi } from '../../api/client';
import type {
  MovimentacaoResponseDto,
  OrdemMovimentacao,
  TipoMovimentacao,
} from '../../api/generated';
import { movimentacoesListQuery, resumoQuery } from '../../api/queries';
import type { OrdemDaLista } from '../../api/queries';
import { formatMoney, formatNumber, formatQuantity } from '../../lib/format';
import { TIPO_VARIANT } from '../../lib/labels';
import { ordenarLinhas } from '../../lib/ordenacao';
import type { Ordenacao } from '../../lib/ordenacao';
import {
  colunasDaTabela,
  colunasParaExportar,
  leitorDeOrdem,
  useColunasOcultas,
} from '../../lib/tabela';
import type { ColunaApp } from '../../lib/tabela';
import { ExportarLista } from '../ExportarLista';
import type { FiltrosRelatorio } from '../../lib/relatorioFiltros';
import {
  pontosDaSerie,
  pontosPorUnidade,
  rotuloCompletoDoPeriodo,
} from '../../lib/report';
import type { QuantidadeDaUnidade } from '../../lib/report';
import { Ausente } from '../Ausente';
import { AppIcon } from '../AppIcon';
import { InfoTip } from '../InfoTip';

interface Props {
  filtros: FiltrosRelatorio;
  /** Start of the page period (`YYYY-MM-DD`); none means all time. */
  de?: string;
  fusoHorario?: string;
}

const TAMANHO_PAGINA = 50;

/**
 * One date of the table. A count of lançamentos has no unit (one entry with an
 * empty unit); a quantity is kept per unit, because units are never summed.
 */
interface LinhaData {
  periodo: string;
  /** How many lançamentos (entradas + saídas) the date had. */
  lancamentos: number;
  entradas: QuantidadeDaUnidade[];
  saidas: QuantidadeDaUnidade[];
}

const somar = (parcelas: QuantidadeDaUnidade[]) =>
  Math.round(parcelas.reduce((total, p) => total + p.valor, 0) * 1000) / 1000;

/** `YYYY-MM-DD` as a date at local midnight (a day, with no time zone shift). */
const dataLocal = (ymd: string) => {
  const [a, m, d] = ymd.split('-').map(Number);
  return new Date(a, m - 1, d);
};

/** The type as the table names it (no arrow, unlike the history of an item). */
const NOME_DO_TIPO: Record<TipoMovimentacao, string> = {
  ENTRADA: 'Entrada',
  SAIDA: 'Saída',
  TRANSFERENCIA: 'Transferência',
};

/** The filters of the page that every query of this view carries. */
const dosFiltros = (filtros: FiltrosRelatorio) => ({
  itemId: filtros.itemId ?? undefined,
  categoriaId: filtros.categoriaId ?? undefined,
  projetoId: filtros.projetoId ?? undefined,
  localizacaoId: filtros.localizacaoId ?? undefined,
  semEndereco: filtros.semEndereco || undefined,
  notaFiscal: filtros.notaFiscal.trim() || undefined,
});

/**
 * "Histórico por dia": one row per DATE THAT HAD MOVEMENTS (days without any
 * are not listed), with a filter by single date and/or by period. The most
 * recent day opens by itself; clicking a row (or filtering for a date) opens
 * what moved that day: item, tipo, quantidade, valor, responsável, projeto and
 * localização. Everything comes from the real movements; with none, it says so.
 */
export function MovimentacoesPorData({ filtros, de, fusoHorario }: Props) {
  const [dataUnica, setDataUnica] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  // `undefined` = the user has not chosen: the most recent day is the open one; `null` = all closed.
  const [selecionada, setSelecionada] = useState<string | null | undefined>(
    undefined,
  );
  const [pagina, setPagina] = useState(1);

  const periodoInvalido = !dataUnica && !!inicio && !!fim && inicio > fim;
  // A single date wins over the period fields; without either, the page period applies.
  const intervalo = dataUnica
    ? { de: dataUnica, ate: dataUnica }
    : { de: inicio || de, ate: fim || undefined };

  const diasQ = useQuery({
    ...resumoQuery({
      ...dosFiltros(filtros),
      ...intervalo,
      agrupar: 'DIA',
      grupo: 'GERAL',
      fusoHorario,
    }),
    enabled: !periodoInvalido,
    placeholderData: previous => previous,
  });

  // Only dates with movements: the API returns just those, and the points are
  // not padded with zeros here (unlike the chart).
  // Every unit counts: a date whose movements are all in a unit other than UN is
  // listed too, and each quantity shows under its own unit (nothing is converted).
  const linhas = useMemo<LinhaData[]>(() => {
    if (!diasQ.data) return [];
    const lancamentos = new Map(
      pontosDaSerie(diasQ.data.serie, 'lancamentos').map(ponto => [
        ponto.periodo,
        ponto.entradas + ponto.saidas,
      ]),
    );
    return pontosPorUnidade(diasQ.data.serie)
      .map(ponto => ({
        ...ponto,
        lancamentos: lancamentos.get(ponto.periodo) ?? 0,
      }))
      .filter(linha => somar(linha.entradas) + somar(linha.saidas) > 0)
      .sort((a, b) => b.periodo.localeCompare(a.periodo));
  }, [diasQ.data]);

  const unidadesDaTabela = useMemo(
    () =>
      [
        ...new Set(
          linhas.flatMap(linha =>
            [...linha.entradas, ...linha.saidas].map(p => p.unidade),
          ),
        ),
      ].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [linhas],
  );

  // The date being detailed: the single-date filter, the clicked row, or the most recent day.
  const dataDetalhe =
    dataUnica ||
    (selecionada === undefined ? (linhas[0]?.periodo ?? null) : selecionada);

  // A selected row that left the table (new filters) is forgotten.
  useEffect(() => {
    if (selecionada && !linhas.some(linha => linha.periodo === selecionada)) {
      setSelecionada(undefined);
    }
  }, [linhas, selecionada]);

  useEffect(() => {
    setPagina(1);
  }, [dataDetalhe, filtros]);

  const [ordem, setOrdem] = useState<Ordenacao | null>(null);

  /** The cell of a tipo: each unit that moved, or a zero in the unit of the date. */
  const textoDaCelula = (parcelas: QuantidadeDaUnidade[], linha: LinhaData) => {
    if (parcelas.length === 0) {
      const [primeira] = [...linha.entradas, ...linha.saidas];
      return formatQuantity(0, primeira?.unidade ?? '');
    }
    return parcelas.map(p => formatQuantity(p.valor, p.unidade)).join(' · ');
  };
  // With more than one unit in the table the file gets one column per unit, so
  // no number in it mixes units; with a single unit it is the same as always.
  const exportarPorUnidade = unidadesDaTabela.length > 1;
  const exportarTipo = (tipo: 'entradas' | 'saidas', titulo: string) =>
    exportarPorUnidade
      ? unidadesDaTabela.map(unidade => ({
          header: `${titulo} (${unidade})`,
          tipo: 'decimal' as const,
          valor: (linha: LinhaData) =>
            linha[tipo].find(p => p.unidade === unidade)?.valor ?? 0,
        }))
      : {
          tipo: 'decimal' as const,
          valor: (linha: LinhaData) => somar(linha[tipo]),
        };
  const rotuloDaMedida =
    unidadesDaTabela.length === 1
      ? `Quantidade (${unidadesDaTabela[0]})`
      : unidadesDaTabela.length > 1
        ? 'Quantidade (por unidade)'
        : 'Quantidade';

  const colunas: ColunaApp<LinhaData>[] = [
    {
      key: 'data',
      header: 'Data',
      sortable: true,
      // The day itself (a date), so it sorts by calendar order, not as text.
      ordem: ponto => dataLocal(ponto.periodo),
      render: ponto => (
        <span className="rel-dia">
          <span
            className={`rel-dia__seta${ponto.periodo === dataDetalhe ? ' rel-dia__seta--aberta' : ''}`}
          >
            <AppIcon name="chevron-right" size={16} />
          </span>
          <span className="app-strong">
            {rotuloCompletoDoPeriodo(ponto.periodo, 'DIA')}
          </span>
        </span>
      ),
      exportar: { tipo: 'data', valor: ponto => dataLocal(ponto.periodo) },
    },
    {
      key: 'lancamentos',
      header: 'Lançamentos',
      align: 'right',
      sortable: true,
      ordem: ponto => ponto.lancamentos,
      render: ponto => formatNumber(ponto.lancamentos),
      exportar: {
        tipo: 'decimal',
        valor: ponto => ponto.lancamentos,
      },
    },
    {
      key: 'entradas',
      header: 'Entradas',
      align: 'right',
      sortable: true,
      // Units are not comparable: a date with more than one unit sorts by the plain sum of its numbers.
      ordem: ponto => somar(ponto.entradas),
      render: ponto => (
        <span className="rel-valor rel-valor--entrada">
          {textoDaCelula(ponto.entradas, ponto)}
        </span>
      ),
      exportar: exportarTipo('entradas', 'Entradas'),
    },
    {
      key: 'saidas',
      header: 'Saídas',
      align: 'right',
      sortable: true,
      ordem: ponto => somar(ponto.saidas),
      render: ponto => (
        <span className="rel-valor rel-valor--saida">
          {textoDaCelula(ponto.saidas, ponto)}
        </span>
      ),
      exportar: exportarTipo('saidas', 'Saídas'),
    },
    {
      key: 'medida',
      header: 'Medida',
      soExportar: true,
      exportar: { valor: () => rotuloDaMedida },
    },
  ];
  const linhasOrdenadas = ordenarLinhas(linhas, ordem, leitorDeOrdem(colunas));

  return (
    <div className="rel-bloco rel-historico">
      <div className="rel-bloco__cab rel-historico__cab">
        <div className="rel-titulo">
          <h3 className="rel-h3">
            Histórico por dia
            <InfoTip
              rotulo="Sobre o histórico por dia"
              texto="Data única mostra só esse dia e os itens movimentados nele; com ela escolhida, De e Até ficam de fora. Cada quantidade aparece na sua unidade: as unidades não são somadas nem convertidas."
            />
          </h3>
          <p className="rel-sub">
            Só aparecem os dias com movimentação. Clique em um dia para ver os
            itens movimentados nele.
          </p>
        </div>
        <ExportarLista
          colunas={colunasParaExportar(colunas)}
          obterLinhas={() => linhasOrdenadas}
          arquivo="datas-com-movimentacoes"
          planilha="Datas"
          size="md"
          disabled={linhas.length === 0}
        />
      </div>

      <div className="rel-datas">
        <Input
          label="Data única"
          type="date"
          value={dataUnica}
          onChange={event => setDataUnica(event.target.value)}
        />
        <Input
          label="De"
          type="date"
          value={inicio}
          max={fim || undefined}
          disabled={!!dataUnica}
          onChange={event => setInicio(event.target.value)}
        />
        <Input
          label="Até"
          type="date"
          value={fim}
          min={inicio || undefined}
          disabled={!!dataUnica}
          onChange={event => setFim(event.target.value)}
        />
        <Button
          variant="secondary"
          disabled={!dataUnica && !inicio && !fim}
          onClick={() => {
            setDataUnica('');
            setInicio('');
            setFim('');
          }}
        >
          Limpar datas
        </Button>
      </div>

      {periodoInvalido ? (
        <InlineBanner tone="warning">
          A data inicial é depois da data final. Ajuste o período.
        </InlineBanner>
      ) : diasQ.isLoading ? (
        <span className="app-muted">Carregando datas…</span>
      ) : diasQ.isError && !diasQ.data ? (
        <ErrorState
          title="Não foi possível carregar as datas"
          message={errorMessage(diasQ.error)}
          onRetry={() => diasQ.refetch()}
        />
      ) : (
        <div className="rel-tabela">
          <DataTable
            caption="Datas com movimentações"
            columns={colunasDaTabela(colunas)}
            rows={linhasOrdenadas}
            rowKey="periodo"
            stickyFirstColumn={false}
            sort={ordem}
            onSortChange={setOrdem}
            rowClassName={linha =>
              linha.periodo === dataDetalhe ? 'app-row-selecionada' : undefined
            }
            // The day opens right under its own date, not after the whole table.
            renderDetail={linha =>
              linha.periodo === dataDetalhe ? (
                <MovimentosDoDia
                  data={linha.periodo}
                  filtros={filtros}
                  fusoHorario={fusoHorario}
                  pagina={pagina}
                  onPagina={setPagina}
                />
              ) : null
            }
            onRowClick={linha =>
              setSelecionada(
                linha.periodo === dataDetalhe ? null : linha.periodo,
              )
            }
            emptyState={
              <EmptyState
                title="Nenhuma data com movimentações"
                description={
                  dataUnica
                    ? 'Não houve entradas nem saídas nesta data com os filtros escolhidos.'
                    : 'Não há entradas nem saídas no período e nos filtros escolhidos.'
                }
              />
            }
          />
        </div>
      )}

      {/* A date with no row (no movement under the filters) is still explained, below the table. */}
      {dataDetalhe && !linhas.some(linha => linha.periodo === dataDetalhe) && (
        <MovimentosDoDia
          data={dataDetalhe}
          filtros={filtros}
          fusoHorario={fusoHorario}
          pagina={pagina}
          onPagina={setPagina}
        />
      )}
    </div>
  );
}

interface DiaProps {
  data: string;
  filtros: FiltrosRelatorio;
  fusoHorario?: string;
  pagina: number;
  onPagina: (pagina: number) => void;
}

/** What moved on one date, with the filters of the page. */
function MovimentosDoDia({
  data,
  filtros,
  fusoHorario,
  pagina,
  onPagina,
}: DiaProps) {
  // The server sorts (the day may have more rows than one page).
  const [ordem, setOrdem] = useState<OrdemDaLista<OrdemMovimentacao> | null>(
    null,
  );
  const { ocultas, definir: definirOcultas } = useColunasOcultas(
    'movimentos-do-dia',
    ['valor'],
  );
  const consulta = {
    ...dosFiltros(filtros),
    de: data,
    ate: data,
    fusoHorario,
    ...(ordem ? { ordenarPor: ordem.key, direcao: ordem.direction } : {}),
  };
  const movimentosQ = useQuery({
    ...movimentacoesListQuery({
      ...consulta,
      page: pagina,
      pageSize: TAMANHO_PAGINA,
    }),
    placeholderData: previous => previous,
  });

  /** Every movement of the day under the sort on screen (not only the page). */
  const obterLinhasParaExportar = async () => {
    const todas: MovimentacaoResponseDto[] = [];
    for (let p = 1; p <= 100; p++) {
      const resposta = await callApi(() =>
        movimentacoesApi.movimentacoesControllerListar({
          ...consulta,
          page: p,
          pageSize: 100,
        }),
      );
      todas.push(...resposta.items);
      if (p >= resposta.meta.totalPages) break;
    }
    return todas;
  };

  const todasAsColunas: ColunaApp<MovimentacaoResponseDto>[] = [
    {
      key: 'item',
      header: 'Item',
      sortable: true,
      exportar: [
        { header: 'Item', valor: mov => mov.item.codigo },
        { header: 'Descrição', valor: mov => mov.item.descricao },
      ],
      render: mov => (
        <div className="app-stack-1">
          <span className="app-code">{mov.item.codigo}</span>
          <span className="app-muted app-descricao">{mov.item.descricao}</span>
        </div>
      ),
    },
    {
      key: 'tipo',
      header: 'Tipo',
      sortable: true,
      render: mov => (
        <Badge variant={TIPO_VARIANT[mov.tipo]}>{NOME_DO_TIPO[mov.tipo]}</Badge>
      ),
      exportar: {
        valor: mov => NOME_DO_TIPO[mov.tipo],
      },
    },
    {
      key: 'quantidade',
      header: 'Quantidade',
      align: 'right',
      sortable: true,
      render: mov => formatQuantity(mov.quantidade, mov.item.unidade),
      exportar: [
        { header: 'Quantidade', tipo: 'decimal', valor: mov => mov.quantidade },
        { header: 'Unidade', valor: mov => mov.item.unidade },
      ],
    },
    {
      key: 'valor',
      header: 'Valor',
      align: 'right',
      sortable: true,
      ocultavel: true,
      render: mov =>
        mov.valor === null ? <Ausente /> : formatMoney(mov.valor),
      exportar: {
        header: 'Valor (R$)',
        tipo: 'moeda',
        valor: mov => mov.valor,
      },
    },
    {
      key: 'responsavel',
      header: 'Responsável',
      sortable: true,
      ocultavel: true,
      render: mov => mov.responsavel ?? <Ausente />,
      exportar: { valor: mov => mov.responsavel },
    },
    {
      key: 'projeto',
      header: 'Projeto',
      sortable: true,
      ocultavel: true,
      render: mov =>
        mov.projeto ? (
          `${mov.projeto.codigo} — ${mov.projeto.nome}`
        ) : (
          <Ausente />
        ),
      exportar: {
        valor: mov =>
          mov.projeto ? `${mov.projeto.codigo} — ${mov.projeto.nome}` : null,
      },
    },
    {
      key: 'localizacao',
      header: 'Localização',
      sortable: true,
      ocultavel: true,
      render: mov => mov.item.localizacao ?? <Ausente />,
      exportar: { valor: mov => mov.item.localizacao },
    },
  ];

  // Same logic as the item list: hide what is not needed so the table fits.
  const colunas = todasAsColunas.filter(
    coluna => !(coluna.ocultavel && ocultas.includes(coluna.key)),
  );
  const opcoesDeColunas = todasAsColunas
    .filter(coluna => coluna.ocultavel)
    .map(coluna => ({ value: coluna.key, label: String(coluna.header) }));
  const colunasVisiveis = opcoesDeColunas
    .map(opcao => opcao.value)
    .filter(chave => !ocultas.includes(chave));

  const dados = movimentosQ.data;

  return (
    <div className="rel-detalhe">
      <div className="rel-detalhe__cab">
        <h4 className="rel-h4">
          Itens movimentados em {rotuloCompletoDoPeriodo(data, 'DIA')}
          <InfoTip
            rotulo="Sobre o valor e a localização"
            texto="O valor de cada movimento é a quantidade multiplicada pelo valor unitário atual do item; sem valor unitário, aparece “—”. A localização é a atual do item."
          />
        </h4>
        {!(movimentosQ.isError && !dados) && (
          <div className="app-table-tools">
            <MultiSelectPopover
              label="Colunas"
              ariaLabel="Escolher as colunas visíveis"
              rotuloSelecionarTodas="Exibir todas"
              options={opcoesDeColunas}
              selected={colunasVisiveis}
              onChange={visiveis =>
                definirOcultas(
                  opcoesDeColunas
                    .map(opcao => String(opcao.value))
                    .filter(chave => !visiveis.map(String).includes(chave)),
                )
              }
            />
            <ExportarLista
              colunas={colunasParaExportar(colunas)}
              obterLinhas={obterLinhasParaExportar}
              arquivo={`movimentacoes-${data}`}
              planilha="Movimentações"
              disabled={!dados || dados.items.length === 0}
            />
          </div>
        )}
      </div>
      {movimentosQ.isError && !dados ? (
        <ErrorState
          title="Não foi possível carregar os movimentos"
          message={errorMessage(movimentosQ.error)}
          onRetry={() => movimentosQ.refetch()}
        />
      ) : (
        <>
          <DataTable
            sort={ordem}
            onSortChange={proxima => {
              setOrdem(proxima as OrdemDaLista<OrdemMovimentacao> | null);
              onPagina(1);
            }}
            caption={`Itens movimentados em ${rotuloCompletoDoPeriodo(data, 'DIA')}`}
            columns={colunas}
            rows={dados?.items ?? []}
            rowKey="id"
            loading={movimentosQ.isLoading}
            loadingLabel="Carregando movimentos…"
            stickyFirstColumn={false}
            emptyState={
              <EmptyState
                title="Sem movimentações nesta data"
                description="Não houve entradas nem saídas nesta data com os filtros escolhidos."
              />
            }
          />
          {dados && <Pagination meta={dados.meta} onPageChange={onPagina} />}
        </>
      )}
    </div>
  );
}
