import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  MultiSelectPopover,
  Pagination,
  Spinner,
  StatCard,
} from 'br-inova-design-system';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { DataTable } from '../../components/DataTable';
import { StatusItem, TipoMovimentacao } from '../../api/generated';
import type {
  MovimentacaoResponseDto,
  OrdemMovimentacao,
} from '../../api/generated';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { itensApi } from '../../api/client';
import { arvoreDeLocaisQuery, historicoQuery, itemQuery } from '../../api/queries';
import { achatarArvoreDeLocais } from '../../components/LocalSelect';
import type { OrdemDaLista } from '../../api/queries';
import { ExcluirItem } from '../../components/ExcluirItem';
import { ExportarLista } from '../../components/ExportarLista';
import { useVoltar } from '../../hooks/useVoltar';
import { idDoTexto } from '../../lib/ids';
import { colunasParaExportar, useColunasOcultas } from '../../lib/tabela';
import type { ColunaApp } from '../../lib/tabela';
import { Ausente } from '../../components/Ausente';
import { EnderecoCelula } from '../../components/EnderecoCelula';
import { ObservacaoCelula } from '../../components/ObservacaoCelula';
import { useSessao } from '../../auth/session';
import { PageLayout } from '../../components/PageLayout';
import { EnderecosDoItem } from './EnderecosDoItem';
import { ItemDetalhes } from './ItemDetalhes';
import {
  formatDateTime,
  formatNumber,
  formatQuantity,
  formatSigned,
} from '../../lib/format';
import {
  MOTIVO_LABEL,
  STATUS_LABEL,
  STATUS_VARIANT,
  TIPO_LABEL,
  TIPO_VARIANT,
} from '../../lib/labels';

/** History of one item: every entrada and saida, most recent first. */
export function ItemHistorico() {
  const { id: idDaRota } = useParams();
  // An id that is not a number is an item that does not exist.
  const id = idDoTexto(idDaRota);
  const navigate = useNavigate();
  const { podeEditar, ehAdmin } = useSessao();
  const voltar = useVoltar();
  const [excluindo, setExcluindo] = useState(false);
  const [page, setPage] = useState(1);
  const [ordem, setOrdem] = useState<OrdemDaLista<OrdemMovimentacao> | null>(
    null,
  );

  const { ocultas, definir: definirOcultas } = useColunasOcultas('historico');

  const itemQ = useQuery({ ...itemQuery(id ?? 0), enabled: id !== null });
  // O endereço de cada lançamento vem como id: os caminhos saem da árvore de locais COM os inativos (um lançamento
  // antigo pode ter sido feito num local que foi desativado depois).
  const locaisQ = useQuery(arvoreDeLocaisQuery(true));
  const caminhoDoLocal = (idLocal: number | null): string | null => {
    if (idLocal === null) return null;
    const local = achatarArvoreDeLocais(locaisQ.data?.itens ?? []).find(l => l.id === idLocal);
    return local ? (local.caminho ?? local.nome) : null;
  };
  const historicoQ = useQuery({
    ...historicoQuery(id ?? 0, page, ordem),
    enabled: id !== null,
    placeholderData: previous => previous,
  });

  if (
    id === null ||
    (itemQ.isError &&
      itemQ.error instanceof ApiError &&
      itemQ.error.status === 404)
  ) {
    return (
      <PageLayout backToItems>
        <ErrorState
          title="Item não encontrado"
          message="O item que você tentou abrir não existe ou foi removido."
          onRetry={() => navigate('/itens')}
        />
      </PageLayout>
    );
  }

  const item = itemQ.data;
  const baixado = item?.status === StatusItem.Baixado;

  const todasAsColunas: ColunaApp<MovimentacaoResponseDto>[] = [
    {
      key: 'dataMov',
      header: 'Data/hora',
      sortable: true,
      // One line, never cut: the table scrolls inside its own box instead.
      render: mov => (
        <span className="app-nowrap">{formatDateTime(mov.dataMov)}</span>
      ),
      exportar: {
        header: 'Data/hora',
        tipo: 'dataHora',
        valor: mov => mov.dataMov,
      },
    },
    {
      key: 'tipo',
      header: 'Tipo',
      sortable: true,
      render: mov => (
        <Badge variant={TIPO_VARIANT[mov.tipo]}>{TIPO_LABEL[mov.tipo]}</Badge>
      ),
      exportar: { header: 'Tipo', valor: mov => TIPO_LABEL[mov.tipo] },
    },
    {
      key: 'motivo',
      header: 'Motivo',
      sortable: true,
      ocultavel: true,
      render: mov => MOTIVO_LABEL[mov.motivo],
      exportar: { header: 'Motivo', valor: mov => MOTIVO_LABEL[mov.motivo] },
    },
    {
      key: 'quantidade',
      header: 'Quantidade',
      align: 'right',
      sortable: true,
      ocultavel: true,
      render: mov => (
        <span className="app-strong">
          {mov.tipo === TipoMovimentacao.Transferencia
            ? formatNumber(mov.quantidade)
            : formatSigned(
                mov.quantidade,
                mov.tipo === TipoMovimentacao.Entrada ? 1 : -1,
              )}
        </span>
      ),
      exportar: {
        header: 'Quantidade',
        tipo: 'decimal',
        // Entradas add and saídas take away: the sign is part of the number.
        valor: mov =>
          mov.tipo === TipoMovimentacao.Saida ? -mov.quantidade : mov.quantidade,
      },
    },
    {
      key: 'volume',
      header: 'Volume',
      align: 'right',
      sortable: true,
      ocultavel: true,
      render: mov => (mov.volume > 0 ? formatNumber(mov.volume) : <Ausente />),
      exportar: { header: 'Volume', tipo: 'decimal', valor: mov => mov.volume },
    },
    {
      key: 'observacao',
      header: 'Observação',
      ocultavel: true,
      // Right after the quantities, so it is on screen without scrolling sideways:
      // only a "ver" button, the whole text opens in a popup (F-04).
      render: mov =>
        mov.observacao ? (
          <ObservacaoCelula texto={mov.observacao} />
        ) : (
          <Ausente />
        ),
      exportar: { header: 'Observação', valor: mov => mov.observacao },
    },
    {
      key: 'projeto',
      header: 'Projeto',
      sortable: true,
      ocultavel: true,
      render: mov =>
        mov.projeto ? (
          <span className="app-code">{mov.projeto.codigo}</span>
        ) : (
          <Ausente />
        ),
      exportar: { header: 'Projeto', valor: mov => mov.projeto?.codigo },
    },
    {
      key: 'endereco',
      header: 'Endereço',
      ocultavel: true,
      // A transferência mostra de onde para onde; os lançamentos antigos (de antes do endereçamento) não têm endereço.
      render: mov => {
        const de = caminhoDoLocal(mov.localizacaoId);
        const para = caminhoDoLocal(mov.localizacaoDestinoId);
        if (!de && !para) return <Ausente />;
        return mov.tipo === TipoMovimentacao.Transferencia ? (
          <EnderecoCelula de={de} para={para} />
        ) : (
          <EnderecoCelula de={de} />
        );
      },
      exportar: [
        { header: 'Endereço', valor: mov => caminhoDoLocal(mov.localizacaoId) },
        { header: 'Endereço de destino', valor: mov => caminhoDoLocal(mov.localizacaoDestinoId) },
      ],
    },
    {
      key: 'responsavel',
      header: 'Responsável',
      sortable: true,
      ocultavel: true,
      render: mov => mov.responsavel ?? <Ausente />,
      exportar: { header: 'Responsável', valor: mov => mov.responsavel },
    },
    {
      key: 'documento',
      header: 'Documento / Destino',
      sortable: true,
      ocultavel: true,
      render: mov => {
        const principal =
          mov.tipo === TipoMovimentacao.Entrada ? mov.documento : mov.destino;
        const outro =
          mov.tipo === TipoMovimentacao.Entrada ? mov.destino : mov.documento;
        return (
          <div className="app-stack-1">
            <span>{principal ?? <Ausente />}</span>
            {mov.notaFiscal && (
              <Badge variant="info">NF-e {mov.notaFiscal.numero}</Badge>
            )}
            {outro && <span className="app-muted">{outro}</span>}
          </div>
        );
      },
      exportar: [
        { header: 'Documento', valor: mov => mov.documento },
        { header: 'Destino', valor: mov => mov.destino },
      ],
    },
    {
      key: 'usuario',
      header: 'Usuário',
      sortable: true,
      ocultavel: true,
      exportar: { header: 'Usuário', valor: mov => mov.usuario },
    },
  ];

  // Same logic as the item list: the person hides what they do not need, so the
  // table fits the screen. Data/hora and Tipo are always there.
  const columns = todasAsColunas.filter(
    coluna => !(coluna.ocultavel && ocultas.includes(coluna.key)),
  );
  const opcoesDeColunas = todasAsColunas
    .filter(coluna => coluna.ocultavel)
    .map(coluna => ({ value: coluna.key, label: String(coluna.header) }));
  const colunasVisiveis = opcoesDeColunas
    .map(opcao => opcao.value)
    .filter(chave => !ocultas.includes(chave));

  /** Every movement of the item under the sort on screen (not only the page). */
  const obterLinhasParaExportar = async () => {
    const todas: MovimentacaoResponseDto[] = [];
    for (let pagina = 1; pagina <= 100; pagina++) {
      const resposta = await callApi(() =>
        itensApi.itemMovimentacoesControllerListarDoItem({
          id,
          page: pagina,
          pageSize: 100,
          ...(ordem ? { ordenarPor: ordem.key, direcao: ordem.direction } : {}),
        }),
      );
      todas.push(...resposta.items);
      if (pagina >= resposta.meta.totalPages) break;
    }
    return todas;
  };

  return (
    <PageLayout backToItems>
      <CabecalhoPagina
        title={item ? `Histórico · ${item.codigo}` : 'Histórico'}
        description={item?.descricao}
        actions={
          item && (
            <span className="app-row">
              {podeEditar && (
                <>
                  <Button
                    variant="ghost"
                    onClick={() => navigate(`/itens/${item.id}/editar`)}
                  >
                    Editar item
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={baixado}
                    onClick={() => navigate(`/saida?itemId=${item.id}`)}
                  >
                    Lançar saída
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={baixado}
                    onClick={() => navigate(`/entrada?itemId=${item.id}`)}
                  >
                    Lançar entrada
                  </Button>
                </>
              )}
              {ehAdmin && (
                <Button variant="danger" onClick={() => setExcluindo(true)}>
                  Excluir item
                </Button>
              )}
            </span>
          )
        }
      />

      <ExcluirItem
        item={excluindo && item ? item : null}
        onClose={() => setExcluindo(false)}
        // Back to where the user came from (the list, with its filters).
        onExcluido={() => {
          setExcluindo(false);
          voltar();
        }}
      />

      {itemQ.isLoading && <Spinner label="Carregando item…" />}
      {itemQ.isError && !item && (
        <ErrorState
          message={errorMessage(itemQ.error)}
          onRetry={() => itemQ.refetch()}
        />
      )}

      {item && <ItemDetalhes item={item} />}

      {item && <EnderecosDoItem item={item} />}

      {item && (
        <div className="app-stats">
          <StatCard
            label="Saldo"
            value={formatQuantity(item.quantidade, item.unidade)}
            tone={item.abaixoDoMinimo ? 'danger' : 'default'}
            ariaLabel={`Saldo atual: ${formatQuantity(item.quantidade, item.unidade)}`}
            badge={
              item.abaixoDoMinimo ? (
                <Badge variant="danger">
                  <Icon name="exclamation-triangle" size={14} /> Abaixo do
                  mínimo
                </Badge>
              ) : undefined
            }
          />
          <StatCard
            label="Volume"
            value={formatNumber(item.volume)}
            ariaLabel={`Volume atual: ${formatNumber(item.volume)}`}
          />
          <StatCard
            label="Mínimo"
            value={
              item.estoqueMinimo === null
                ? '—'
                : formatNumber(item.estoqueMinimo)
            }
            ariaLabel={`Estoque mínimo: ${item.estoqueMinimo === null ? 'não definido' : formatNumber(item.estoqueMinimo)}`}
          />
          <StatCard
            label="Status"
            value={STATUS_LABEL[item.status]}
            tone={
              STATUS_VARIANT[item.status] === 'success' ? 'success' : 'default'
            }
            ariaLabel={`Status do item: ${STATUS_LABEL[item.status]}`}
          />
        </div>
      )}

      {historicoQ.isError && !historicoQ.data ? (
        <ErrorState
          message={errorMessage(historicoQ.error)}
          onRetry={() => historicoQ.refetch()}
        />
      ) : (
        <>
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
              colunas={colunasParaExportar(columns)}
              obterLinhas={obterLinhasParaExportar}
              arquivo={`historico-${item?.codigo ?? 'item'}`}
              planilha="Histórico"
              disabled={!historicoQ.data || historicoQ.data.items.length === 0}
            />
          </div>
          <div className="app-tabela-rolavel">
            <Card padding="none">
              <DataTable
                sort={ordem}
                onSortChange={proxima => {
                  setOrdem(proxima as OrdemDaLista<OrdemMovimentacao> | null);
                  setPage(1);
                }}
                caption={`Histórico do item ${item?.codigo ?? ''}`}
                columns={columns}
                rows={historicoQ.data?.items ?? []}
                rowKey="id"
                loading={historicoQ.isLoading}
                loadingLabel="Carregando histórico…"
                stickyFirstColumn={false}
                emptyState={
                  <EmptyState
                    title="Sem movimentações"
                    description="Este item ainda não teve entradas nem saídas."
                    action={
                      !baixado && item ? (
                        <Button
                          variant="secondary"
                          onClick={() => navigate(`/entrada?itemId=${item.id}`)}
                        >
                          Lançar entrada
                        </Button>
                      ) : undefined
                    }
                  />
                }
              />
            </Card>
          </div>
        </>
      )}

      {historicoQ.data && (
        <Pagination
          meta={historicoQ.data.meta}
          disabled={historicoQ.isFetching}
          onPageChange={setPage}
        />
      )}
    </PageLayout>
  );
}
