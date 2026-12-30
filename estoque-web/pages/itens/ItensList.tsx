import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  MultiSelectPopover,
  Pagination,
  Toggle,
} from 'br-inova-design-system';
import { FiltroSuspenso } from '../../components/FiltroSuspenso';
import {
  AcaoCabecalho,
  CabecalhoPagina,
} from '../../components/CabecalhoPagina';
import { DataTable } from '../../components/DataTable';
import { StatusItem } from '../../api/generated';
import type { ItemResponseDto, OrdemItem } from '../../api/generated';
import { itensApi } from '../../api/client';
import { itensListQuery } from '../../api/queries';
import { callApi, errorMessage } from '../../api/apiError';
import { ExcluirItem } from '../../components/ExcluirItem';
import { ExportarLista } from '../../components/ExportarLista';
import { EtiquetasModal } from '../../components/EtiquetasModal';
import { ItemActionsPopover } from '../../components/ItemActionsPopover';
import { NotasFiscaisDoItemModal } from '../../components/NotasFiscaisDoItemModal';
import {
  CategoriaSelect,
  FornecedorDaNotaSelect,
  ProjetoSelect,
} from '../../components/selects';
import { useSessao } from '../../auth/session';
import { Ausente } from '../../components/Ausente';
import { ItemThumb } from '../../components/ItemThumb';
import { PageLayout } from '../../components/PageLayout';
import { useDebounced } from '../../hooks/useDebounced';
import {
  formatCnpj,
  formatMoney,
  formatNumber,
  formatQuantity,
  temValor,
} from '../../lib/format';
import { MAXIMO_DE_ETIQUETAS } from '../../lib/etiquetas';
import { idDoTexto } from '../../lib/ids';
import { STATUS_LABEL, STATUS_VARIANT } from '../../lib/labels';
import { lerOrdenacao } from '../../lib/ordenacao';
import { colunasParaExportar, useColunasOcultas } from '../../lib/tabela';
import type { ColunaApp } from '../../lib/tabela';

/** Columns the server can sort the list by (the key of the column is the one of the API). */
const ORDENS: readonly OrdemItem[] = [
  'codigo',
  'descricao',
  'categoria',
  'localizacao',
  'quantidade',
  'estoqueMinimo',
  'valorUnitario',
  'valorTotal',
  'status',
];

/** One page of the export: the biggest the API serves. */
const PAGINA_EXPORTACAO = 100;

const STATUS_FILTER = [
  { value: '', label: 'Todos' },
  { value: StatusItem.Disponivel, label: STATUS_LABEL[StatusItem.Disponivel] },
  { value: StatusItem.EmUso, label: STATUS_LABEL[StatusItem.EmUso] },
  { value: StatusItem.Manutencao, label: STATUS_LABEL[StatusItem.Manutencao] },
  { value: StatusItem.Baixado, label: STATUS_LABEL[StatusItem.Baixado] },
];

const isStatus = (value: string): value is StatusItem =>
  Object.values(StatusItem).includes(value as StatusItem);

/**
 * Items screen: search and filters live in the URL (shareable, and the
 * browser Back button works); the table is the design system `DataTable`.
 */
export function ItensList() {
  const navigate = useNavigate();
  const { podeEditar } = useSessao();
  const [searchParams, setSearchParams] = useSearchParams();

  // Itens marcados para imprimir etiquetas (valem em todas as páginas da lista).
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  // As caixas de marcar só aparecem com a seleção ligada; desligar limpa a marcação.
  const [selecao, setSelecao] = useState(false);
  // Ids cujas etiquetas estão abertas na janela de impressão.
  const [etiquetas, setEtiquetas] = useState<number[] | null>(null);
  const alternarMarca = (id: number) =>
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });

  // Item being deleted (Admin): the confirmation dialog.
  const [excluindo, setExcluindo] = useState<ItemResponseDto | null>(null);
  // Item whose imported NF-e are on screen (the "ver" of the NF-e column).
  const [verNotas, setVerNotas] = useState<ItemResponseDto | null>(null);

  // Item whose mini form is open, and where it is anchored.
  const [aberto, setAberto] = useState<{
    item: ItemResponseDto;
    el: HTMLElement;
    x: number;
  } | null>(null);

  const alternarAcoes = (item: ItemResponseDto, el: HTMLElement, x: number) =>
    setAberto((atual) => (atual?.item.id === item.id ? null : { item, el, x }));

  const urlBusca = searchParams.get('busca') ?? '';
  const urlNotaFiscal = searchParams.get('nf') ?? '';
  const urlSerie = searchParams.get('serie') ?? '';
  const categoriaId = idDoTexto(searchParams.get('categoriaId'));
  const projetoId = idDoTexto(searchParams.get('projetoId'));
  // CNPJ (14 digits) of the emitente; anything else in the URL is ignored.
  const fornecedorParam = searchParams.get('fornecedor') ?? '';
  const fornecedorCnpj = /^\d{14}$/.test(fornecedorParam)
    ? fornecedorParam
    : undefined;
  const statusParam = searchParams.get('status') ?? '';
  const status = isStatus(statusParam) ? statusParam : undefined;
  const abaixoDoMinimo = searchParams.get('abaixo') === '1';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const ordem = lerOrdenacao(searchParams, ORDENS);
  const { ocultas, definir: definirOcultas } = useColunasOcultas('itens');

  // The search box is local state; the URL only follows after the debounce.
  const [buscaText, setBuscaText] = useState(urlBusca);
  const buscaDebounced = useDebounced(buscaText.trim(), 300);
  // Same for the nota fiscal filter (partial match, together with the others).
  const [nfText, setNfText] = useState(urlNotaFiscal);
  const nfDebounced = useDebounced(nfText.trim(), 300);
  // And the número de série, the same way.
  const [serieText, setSerieText] = useState(urlSerie);
  const serieDebounced = useDebounced(serieText.trim(), 300);

  const updateParams = (changes: Record<string, string | undefined>) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        Object.entries(changes).forEach(([key, value]) => {
          if (value) {
            next.set(key, value);
          } else {
            next.delete(key);
          }
        });
        if (!('page' in changes)) {
          next.delete('page');
        }
        return next;
      },
      { replace: true },
    );
  };

  useEffect(() => {
    if (buscaDebounced !== urlBusca) {
      updateParams({ busca: buscaDebounced || undefined });
    }
    // Only react to the debounced text; `updateParams` is recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaDebounced]);

  useEffect(() => {
    if (nfDebounced !== urlNotaFiscal) {
      updateParams({ nf: nfDebounced || undefined });
    }
    // Only react to the debounced text; `updateParams` is recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nfDebounced]);

  useEffect(() => {
    if (serieDebounced !== urlSerie) {
      updateParams({ serie: serieDebounced || undefined });
    }
    // Only react to the debounced text; `updateParams` is recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serieDebounced]);

  const paramsDeOrdem = ordem
    ? { ordenarPor: ordem.key, direcao: ordem.direction }
    : {};

  const listQ = useQuery({
    ...itensListQuery({
      page,
      pageSize: 20,
      busca: urlBusca || undefined,
      notaFiscal: urlNotaFiscal || undefined,
      numeroSerie: urlSerie || undefined,
      categoriaId: categoriaId ?? undefined,
      projetoId: projetoId ?? undefined,
      fornecedorCnpj,
      status,
      abaixoDoMinimo: abaixoDoMinimo || undefined,
      ...paramsDeOrdem,
    }),
    placeholderData: (previous) => previous,
  });

  const hasFilters = !!(
    urlBusca ||
    urlNotaFiscal ||
    urlSerie ||
    categoriaId ||
    projetoId ||
    fornecedorCnpj ||
    status ||
    abaixoDoMinimo
  );

  const clearFilters = () => {
    setBuscaText('');
    setNfText('');
    setSerieText('');
    setSearchParams({}, { replace: true });
  };

  const todasAsColunas: ColunaApp<ItemResponseDto>[] = [
    {
      key: 'marcar',
      header: 'Marcar para etiqueta',
      hideHeader: true,
      width: '44px',
      render: (item) => (
        // O clique na caixa não abre o menu da linha.
        <span onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            className="app-marca"
            aria-label={`Marcar ${item.codigo} para imprimir etiqueta`}
            checked={marcados.has(item.id)}
            onChange={() => alternarMarca(item.id)}
          />
        </span>
      ),
    },
    {
      key: 'imagem',
      header: 'Imagem',
      hideHeader: true,
      width: '64px',
      ocultavel: true,
      render: (item) => <ItemThumb item={item} />,
    },
    {
      key: 'codigo',
      header: 'Código',
      sortable: true,
      render: (item) => (
        <Link className="app-link app-code" to={`/itens/${item.id}/historico`}>
          {item.codigo}
        </Link>
      ),
      exportar: { header: 'Código', valor: (item) => item.codigo },
    },
    {
      key: 'descricao',
      header: 'Descrição',
      sortable: true,
      render: (item) => (
        <div className="app-stack-1">
          <span className="app-descricao">{item.descricao}</span>
          {item.np && <span className="app-muted">NP {item.np}</span>}
        </div>
      ),
      exportar: [
        { header: 'Descrição', valor: (item) => item.descricao },
        { header: 'NP', valor: (item) => item.np },
      ],
    },
    {
      key: 'nfe',
      header: 'NF-e',
      ocultavel: true,
      render: (item) =>
        item.notasFiscais.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Ver notas fiscais de ${item.codigo}`}
            onClick={() => setVerNotas(item)}
          >
            ver
          </Button>
        ) : (
          <Ausente />
        ),
      exportar: {
        header: 'NF-e',
        valor: (item) =>
          item.notasFiscais.length > 0
            ? item.notasFiscais
                .map(n => `${n.numero} (${formatCnpj(n.emitenteCnpj)})`)
                .join('; ')
            : null,
      },
    },
    {
      key: 'categoria',
      header: 'Categoria',
      sortable: true,
      ocultavel: true,
      render: (item) => item.categoria.nome,
      exportar: { header: 'Categoria', valor: (item) => item.categoria.nome },
    },
    {
      key: 'localizacao',
      header: 'Localização',
      sortable: true,
      ocultavel: true,
      render: (item) => item.localizacao ?? <Ausente />,
      exportar: { header: 'Localização', valor: (item) => item.localizacao },
    },
    {
      key: 'quantidade',
      header: 'Saldo',
      align: 'right',
      sortable: true,
      ocultavel: true,
      render: (item) => (
        <div className="app-stack-1">
          <span className="app-strong">
            {formatQuantity(item.quantidade, item.unidade)}
          </span>
          {item.volume > 0 && (
            <span className="app-muted">{formatNumber(item.volume)} vol.</span>
          )}
        </div>
      ),
      exportar: [
        { header: 'Saldo', tipo: 'decimal', valor: (item) => item.quantidade },
        { header: 'Unidade', valor: (item) => item.unidade },
        { header: 'Volume', tipo: 'decimal', valor: (item) => item.volume },
      ],
    },
    {
      key: 'estoqueMinimo',
      header: 'Mínimo',
      align: 'right',
      sortable: true,
      ocultavel: true,
      render: (item) =>
        item.estoqueMinimo === null ? (
          <Ausente />
        ) : (
          formatNumber(item.estoqueMinimo)
        ),
      exportar: {
        header: 'Estoque mínimo',
        tipo: 'decimal',
        valor: (item) => item.estoqueMinimo,
      },
    },
    {
      key: 'valorUnitario',
      header: 'Valor unitário',
      align: 'right',
      sortable: true,
      ocultavel: true,
      render: (item) =>
        temValor(item.valorUnitario) ? (
          formatMoney(item.valorUnitario)
        ) : (
          <Ausente />
        ),
      exportar: {
        header: 'Valor unitário (R$)',
        tipo: 'moeda',
        valor: (item) => item.valorUnitario,
      },
    },
    {
      key: 'valorTotal',
      header: 'Valor total',
      align: 'right',
      sortable: true,
      ocultavel: true,
      render: (item) =>
        temValor(item.valorTotal) ? (
          <span className="app-strong">{formatMoney(item.valorTotal)}</span>
        ) : (
          <Ausente />
        ),
      exportar: {
        header: 'Valor total (R$)',
        tipo: 'moeda',
        valor: (item) => item.valorTotal,
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: (item) => (
        <div className="app-status-celula">
          <Badge variant={STATUS_VARIANT[item.status]}>
            {STATUS_LABEL[item.status]}
          </Badge>
          {item.abaixoDoMinimo && (
            <Badge variant="danger">
              <Icon name="exclamation-triangle" size={14} /> Abaixo do mínimo
            </Badge>
          )}
        </div>
      ),
      exportar: [
        { header: 'Status', valor: (item) => STATUS_LABEL[item.status] },
        {
          header: 'Abaixo do mínimo',
          valor: (item) => (item.abaixoDoMinimo ? 'Sim' : 'Não'),
        },
      ],
    },
  ];

  // Hidden by the user; Código, Descrição and Status are always there (F-02).
  const columns = todasAsColunas.filter(
    (coluna) =>
      (coluna.key !== 'marcar' || selecao) &&
      !(coluna.ocultavel && ocultas.includes(coluna.key)),
  );
  const opcoesDeColunas = todasAsColunas
    .filter((coluna) => coluna.ocultavel)
    .map((coluna) => ({
      value: coluna.key,
      label: coluna.hideHeader ? 'Imagem' : String(coluna.header),
    }));
  const colunasVisiveis = opcoesDeColunas
    .map((opcao) => opcao.value)
    .filter((chave) => !ocultas.includes(String(chave)));

  /** Every row of the list under the filters and the sort on screen (not only the page). */
  const obterLinhasParaExportar = async () => {
    const todas: ItemResponseDto[] = [];
    for (let pagina = 1; pagina <= 100; pagina++) {
      const resposta = await callApi(() =>
        itensApi.itensControllerList({
          page: pagina,
          pageSize: PAGINA_EXPORTACAO,
          busca: urlBusca || undefined,
          notaFiscal: urlNotaFiscal || undefined,
          numeroSerie: urlSerie || undefined,
          categoriaId: categoriaId ?? undefined,
          projetoId: projetoId ?? undefined,
          fornecedorCnpj,
          status,
          abaixoDoMinimo: abaixoDoMinimo || undefined,
          ...paramsDeOrdem,
        }),
      );
      todas.push(...resposta.items);
      if (pagina >= resposta.meta.totalPages) break;
    }
    return todas;
  };

  const emptyState = hasFilters ? (
    <EmptyState
      title="Nenhum item encontrado"
      description="Nenhum item corresponde à busca e aos filtros atuais."
      action={
        <Button variant="secondary" onClick={clearFilters}>
          Limpar filtros
        </Button>
      }
    />
  ) : (
    <EmptyState
      title="Nenhum item cadastrado"
      description="Cadastre o primeiro item para começar a controlar o estoque."
      action={
        podeEditar ? (
          <Button variant="secondary" onClick={() => navigate('/itens/novo')}>
            Cadastrar item
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <PageLayout>
      <CabecalhoPagina
        title="Itens"
        description="Estoque do laboratório de automação"
        actions={
          podeEditar ? (
            <>
              <AcaoCabecalho
                icone="arrow-up-tray"
                rotulo="Lançar saída"
                variante="secondary"
                onClick={() => navigate('/saida')}
              />
              <AcaoCabecalho
                icone="arrow-down-tray"
                rotulo="Lançar entrada"
                variante="secondary"
                onClick={() => navigate('/entrada')}
              />
              <AcaoCabecalho
                icone="plus"
                rotulo="Cadastrar item"
                variante="primary"
                onClick={() => navigate('/itens/novo')}
              />
            </>
          ) : undefined
        }
      />

      <Card padding="sm">
        <div className="app-section">
          <div className="app-filters">
            <Input
              label="Buscar"
              placeholder="Código, NP ou descrição"
              value={buscaText}
              onChange={(event) => setBuscaText(event.target.value)}
            />
            <Input
              label="Nota fiscal"
              placeholder="Número da nota"
              value={nfText}
              onChange={(event) => setNfText(event.target.value)}
            />
            <Input
              label="Número de série"
              placeholder="Parte do número de série"
              value={serieText}
              onChange={(event) => setSerieText(event.target.value)}
            />
            <CategoriaSelect
              criar={false}
              placeholder="Todas"
              value={categoriaId}
              onChange={(valor) =>
                updateParams({
                  categoriaId: valor === null ? undefined : String(valor),
                })
              }
            />
            <ProjetoSelect
              criar={false}
              placeholder="Todos"
              value={projetoId}
              onChange={(valor) =>
                updateParams({
                  projetoId: valor === null ? undefined : String(valor),
                })
              }
            />
            <FornecedorDaNotaSelect
              placeholder="Todos"
              value={fornecedorCnpj ?? null}
              onChange={(valor) =>
                updateParams({ fornecedor: valor ?? undefined })
              }
            />
          </div>
          <div className="app-row">
            <FiltroSuspenso
              rotulo="Status"
              ariaLabel="Filtrar por status"
              options={STATUS_FILTER}
              value={status ?? ''}
              onChange={(value) => updateParams({ status: value || undefined })}
            />
            <Toggle
              label="Só abaixo do mínimo"
              checked={abaixoDoMinimo}
              onChange={(checked) =>
                updateParams({ abaixo: checked ? '1' : undefined })
              }
            />
          </div>
        </div>
      </Card>

      <div className="app-table-tools">
        <Toggle
          label="Seleção"
          checked={selecao}
          onChange={(ligada) => {
            setSelecao(ligada);
            if (!ligada) setMarcados(new Set());
          }}
        />
        {selecao && marcados.size > 0 && (
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setEtiquetas([...marcados])}
            >
              {`Imprimir etiquetas (${Math.min(marcados.size, MAXIMO_DE_ETIQUETAS)})`}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMarcados(new Set())}
            >
              Limpar marcação
            </Button>
          </>
        )}
        <MultiSelectPopover
          label="Colunas"
          ariaLabel="Escolher as colunas visíveis"
          rotuloSelecionarTodas="Exibir todas"
          options={opcoesDeColunas}
          selected={colunasVisiveis}
          onChange={(visiveis) =>
            definirOcultas(
              opcoesDeColunas
                .map((opcao) => String(opcao.value))
                .filter((chave) => !visiveis.map(String).includes(chave)),
            )
          }
        />
        <ExportarLista
          colunas={colunasParaExportar(columns)}
          obterLinhas={obterLinhasParaExportar}
          arquivo="itens"
          planilha="Itens"
          disabled={!listQ.data || listQ.data.items.length === 0}
        />
      </div>

      {listQ.isError && !listQ.data ? (
        <ErrorState
          message={errorMessage(listQ.error)}
          onRetry={() => listQ.refetch()}
        />
      ) : (
        <Card padding="none">
          <DataTable
            className="app-cartoes-itens"
            caption="Itens do estoque"
            columns={columns}
            rows={listQ.data?.items ?? []}
            rowKey="id"
            loading={listQ.isLoading}
            loadingLabel="Carregando itens…"
            emptyState={emptyState}
            rowTone={(item) => (item.abaixoDoMinimo ? 'warning' : undefined)}
            stickyFirstColumn={false}
            sort={ordem}
            onSortChange={(proxima) =>
              updateParams({
                ordem: proxima?.key,
                dir: proxima?.direction === 'desc' ? 'desc' : undefined,
              })
            }
            onRowClick={(item, event) => {
              const linha = event.currentTarget;
              const x =
                'clientX' in event
                  ? event.clientX
                  : linha.getBoundingClientRect().left + 24;
              alternarAcoes(item, linha, x);
            }}
          />
        </Card>
      )}

      <ItemActionsPopover
        item={aberto?.item ?? null}
        anchor={aberto?.el ?? null}
        anchorX={aberto?.x}
        onClose={() => setAberto(null)}
        onExcluir={(item) => {
          setAberto(null);
          setExcluindo(item);
        }}
        onEtiqueta={(item) => {
          setAberto(null);
          setEtiquetas([item.id]);
        }}
      />

      {etiquetas && (
        <EtiquetasModal
          tipo="item"
          ids={etiquetas}
          onFechar={() => setEtiquetas(null)}
        />
      )}

      {verNotas && (
        <NotasFiscaisDoItemModal
          item={verNotas}
          onFechar={() => setVerNotas(null)}
        />
      )}

      <ExcluirItem
        item={excluindo}
        onClose={() => setExcluindo(null)}
        // Stays on the list, with the same filters, sort and page (they are in the URL).
        onExcluido={() => setExcluindo(null)}
      />

      {listQ.data && (
        <Pagination
          meta={listQ.data.meta}
          disabled={listQ.isFetching}
          onPageChange={(next) => updateParams({ page: String(next) })}
        />
      )}
    </PageLayout>
  );
}
