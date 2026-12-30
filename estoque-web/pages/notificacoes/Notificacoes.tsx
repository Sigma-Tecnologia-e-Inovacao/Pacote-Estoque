import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
} from 'br-inova-design-system';
import { FiltroSuspenso } from '../../components/FiltroSuspenso';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { DataTable } from '../../components/DataTable';
import { errorMessage } from '../../api/apiError';
import { ExportarLista } from '../../components/ExportarLista';
import { PageLayout } from '../../components/PageLayout';
import { useNotificacoes } from '../../hooks/useNotificacoes';
import { comPlural, formatDateTime } from '../../lib/format';
import { ehNaoLida, TIPO_NOTIFICACAO_LABEL } from '../../lib/notificacoes';
import type { Notificacao, TipoNotificacao } from '../../lib/notificacoes';
import { ordenarLinhas } from '../../lib/ordenacao';
import type { Ordenacao } from '../../lib/ordenacao';
import { colunasParaExportar, leitorDeOrdem } from '../../lib/tabela';
import type { ColunaApp } from '../../lib/tabela';

type FiltroEstado = '' | 'nao-lidas' | 'lidas';
type FiltroTipo = '' | TipoNotificacao;

const FILTRO_ESTADO = [
  { value: '', label: 'Todas' },
  { value: 'nao-lidas', label: 'Não lidas' },
  { value: 'lidas', label: 'Lidas' },
];

const FILTRO_TIPO = [
  { value: '', label: 'Todos os tipos' },
  { value: 'ABAIXO_MINIMO', label: TIPO_NOTIFICACAO_LABEL.ABAIXO_MINIMO },
  { value: 'SEM_ESTOQUE', label: TIPO_NOTIFICACAO_LABEL.SEM_ESTOQUE },
];

/** Notifications shown at first and added by each "Mostrar mais". */
const POR_VEZ = 20;

/**
 * All the notifications and alerts the system raises (items below their
 * minimum stock), with date, description, the related item, and whether each
 * one was read. It reads the same source as the bell, so the counter and this
 * list always agree.
 */
export function Notificacoes() {
  const {
    notificacoes,
    lidas,
    totalNaoLidas,
    isLoading,
    isError,
    error,
    refetch,
    marcarComoLida,
    marcarTodasComoLidas,
  } = useNotificacoes();

  const [estado, setEstado] = useState<FiltroEstado>('');
  const [tipo, setTipo] = useState<FiltroTipo>('');
  const [ordem, setOrdem] = useState<Ordenacao | null>(null);
  const [visiveis, setVisiveis] = useState(POR_VEZ);

  const colunas: ColunaApp<Notificacao>[] = [
    {
      key: 'data',
      header: 'Data',
      sortable: true,
      ordem: n => n.data,
      render: n => formatDateTime(n.data),
      exportar: { header: 'Data', tipo: 'dataHora', valor: n => n.data },
    },
    {
      key: 'tipo',
      header: 'Tipo',
      sortable: true,
      ordem: n => TIPO_NOTIFICACAO_LABEL[n.tipo],
      render: n => (
        <Badge variant={n.tipo === 'SEM_ESTOQUE' ? 'danger' : 'warning'}>
          {TIPO_NOTIFICACAO_LABEL[n.tipo]}
        </Badge>
      ),
      exportar: { header: 'Tipo', valor: n => TIPO_NOTIFICACAO_LABEL[n.tipo] },
    },
    {
      key: 'item',
      header: 'Item',
      sortable: true,
      ordem: n => n.codigo,
      render: n => (
        <Link className="app-link app-code" to={`/itens/${n.itemId}/historico`}>
          {n.codigo}
        </Link>
      ),
      exportar: { header: 'Item', valor: n => n.codigo },
    },
    {
      key: 'descricao',
      header: 'Descrição',
      sortable: true,
      ordem: n => n.descricao,
      render: n => <span className="app-descricao">{n.descricao}</span>,
      exportar: { header: 'Descrição', valor: n => n.descricao },
    },
    {
      key: 'estado',
      header: 'Estado',
      sortable: true,
      ordem: n => (ehNaoLida(n, lidas) ? 0 : 1),
      render: n =>
        ehNaoLida(n, lidas) ? (
          <Badge variant="info">Não lida</Badge>
        ) : (
          <Badge variant="default">Lida</Badge>
        ),
      exportar: {
        header: 'Estado',
        valor: n => (ehNaoLida(n, lidas) ? 'Não lida' : 'Lida'),
      },
    },
    {
      key: 'acoes',
      header: 'Ações',
      hideHeader: true,
      align: 'right',
      render: n =>
        ehNaoLida(n, lidas) ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Marcar como lida: ${n.titulo}`}
            onClick={() => marcarComoLida(n.id)}
          >
            Marcar como lida
          </Button>
        ) : null,
    },
  ];

  const filtradas = useMemo(
    () =>
      notificacoes.filter(
        n =>
          (tipo === '' || n.tipo === tipo) &&
          (estado === '' || (estado === 'nao-lidas') === ehNaoLida(n, lidas)),
      ),
    [notificacoes, tipo, estado, lidas],
  );

  const ordenadas = useMemo(
    () => ordenarLinhas(filtradas, ordem, leitorDeOrdem(colunas)),
    // `colunas` is rebuilt on every render and only feeds the readers above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtradas, ordem],
  );
  const mostradas = ordenadas.slice(0, visiveis);

  const temFiltro = estado !== '' || tipo !== '';
  const limparFiltros = () => {
    setEstado('');
    setTipo('');
    setVisiveis(POR_VEZ);
  };

  const emptyState = temFiltro ? (
    <EmptyState
      title="Nenhuma notificação com esses filtros"
      description="Troque ou limpe os filtros para ver as demais."
      action={
        <Button variant="secondary" onClick={limparFiltros}>
          Limpar filtros
        </Button>
      }
    />
  ) : (
    <EmptyState
      title="Nenhuma notificação"
      description="Nenhum item está abaixo do estoque mínimo no momento."
    />
  );

  return (
    <PageLayout>
      <CabecalhoPagina
        title="Notificações"
        description={
          totalNaoLidas === 0
            ? 'Nenhuma notificação não lida.'
            : `${totalNaoLidas} ${
                totalNaoLidas === 1
                  ? 'notificação não lida'
                  : 'notificações não lidas'
              }.`
        }
        actions={
          <span className="app-row">
            <ExportarLista
              colunas={colunasParaExportar(colunas)}
              obterLinhas={() => ordenadas}
              arquivo="notificacoes"
              planilha="Notificações"
              disabled={isLoading || isError}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={totalNaoLidas === 0}
              onClick={marcarTodasComoLidas}
            >
              Marcar todas como lidas
            </Button>
          </span>
        }
      />

      <Card padding="sm">
        <div className="app-row">
          <FiltroSuspenso
            rotulo="Leitura"
            ariaLabel="Filtrar por estado de leitura"
            options={FILTRO_ESTADO}
            value={estado}
            onChange={valor => {
              setEstado(valor as FiltroEstado);
              setVisiveis(POR_VEZ);
            }}
          />
          <FiltroSuspenso
            rotulo="Tipo"
            ariaLabel="Filtrar por tipo"
            options={FILTRO_TIPO}
            value={tipo}
            onChange={valor => {
              setTipo(valor as FiltroTipo);
              setVisiveis(POR_VEZ);
            }}
          />
        </div>
      </Card>

      {isError ? (
        <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
      ) : (
        <Card padding="none">
          <DataTable
            stickyFirstColumn={false}
            caption="Notificações do estoque"
            columns={colunas}
            rows={mostradas}
            rowKey="id"
            loading={isLoading}
            loadingLabel="Carregando notificações…"
            emptyState={emptyState}
            sort={ordem}
            onSortChange={setOrdem}
          />
        </Card>
      )}

      {ordenadas.length > mostradas.length && (
        <div className="app-center">
          <Button
            variant="secondary"
            onClick={() => setVisiveis(atual => atual + POR_VEZ)}
          >
            Mostrar mais (
            {comPlural(
              ordenadas.length - mostradas.length,
              'restante',
              'restantes',
            )}
            )
          </Button>
        </div>
      )}
    </PageLayout>
  );
}
