import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InlineBanner,
  Input,
  Pagination,
  Select,
} from 'br-inova-design-system';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { DataTable } from '../../components/DataTable';
import { callApi, errorMessage } from '../../api/apiError';
import { usuariosApi } from '../../api/client';
import { AcaoLog, EntidadeLog } from '../../api/generated';
import { idDoTexto } from '../../lib/ids';
import type { EventoAuditoriaResponseDto } from '../../api/generated';
import { auditoriaListQuery } from '../../api/queries';
import { PageLayout } from '../../components/PageLayout';
import { useDebounced } from '../../hooks/useDebounced';
import { formatDateTime } from '../../lib/format';
import {
  ACAO_LOG_LABEL,
  ACAO_LOG_VARIANT,
  ENTIDADE_LOG_LABEL,
} from '../../lib/labels';
import type { ColunaApp } from '../../lib/tabela';

const TAMANHO_PAGINA = 25;

const OPCOES_ACAO = [
  { value: '', label: 'Todas' },
  ...Object.values(AcaoLog).map(valor => ({
    value: valor,
    label: ACAO_LOG_LABEL[valor],
  })),
];

const OPCOES_REGISTRO = [
  { value: '', label: 'Todos' },
  ...Object.values(EntidadeLog).map(valor => ({
    value: valor,
    label: ENTIDADE_LOG_LABEL[valor],
  })),
];

/**
 * The value of a `datetime-local` field (local time, to the minute) as the ISO
 * instant the API takes. The end of the period covers the whole minute that was
 * typed, so "até 15:30" includes what happened at 15:30:45.
 */
const paraInstante = (valor: string, fimDoMinuto = false) => {
  if (!valor) return undefined;
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return undefined;
  return new Date(data.getTime() + (fimDoMinuto ? 59_999 : 0)).toISOString();
};

const colunas: ColunaApp<EventoAuditoriaResponseDto>[] = [
  {
    key: 'quando',
    header: 'Data e hora',
    render: evento => (
      <span className="app-nowrap">
        {formatDateTime(new Date(evento.ocorridoEm))}
      </span>
    ),
  },
  {
    key: 'usuario',
    header: 'Usuário',
    render: evento => <span className="app-strong">{evento.usuarioNome}</span>,
  },
  {
    key: 'acao',
    header: 'Ação',
    render: evento => (
      <Badge variant={ACAO_LOG_VARIANT[evento.acao]}>
        {ACAO_LOG_LABEL[evento.acao]}
      </Badge>
    ),
  },
  {
    key: 'registro',
    header: 'Registro afetado',
    render: evento => (
      <div className="app-stack-1">
        <span className="app-strong app-descricao">{evento.rotulo}</span>
        <span className="app-muted">{ENTIDADE_LOG_LABEL[evento.entidade]}</span>
      </div>
    ),
  },
  {
    key: 'resumo',
    header: 'O que mudou',
    render: evento => <span className="app-descricao">{evento.resumo}</span>,
  },
];

/**
 * Admin-only page: the activity log. Everything that was created, edited,
 * deleted, moved in or out and attached to a record, who did it and when, newest
 * first, with filters by period (date and time), usuário, type of action, kind
 * of record and text. It only reads: records cannot be edited or deleted here
 * nor anywhere else. The server refuses anyone who is not an admin.
 */
export function Log() {
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [usuarioId, setUsuarioId] = useState('');
  const [acao, setAcao] = useState('');
  const [entidade, setEntidade] = useState('');
  const [busca, setBusca] = useState('');
  const buscaDebounced = useDebounced(busca.trim(), 300);
  const [page, setPage] = useState(1);

  const periodoInvalido = !!de && !!ate && de > ate;
  const filtrado = !!(de || ate || usuarioId || acao || entidade || busca);

  // A new filter starts again from the first page.
  useEffect(() => {
    setPage(1);
  }, [de, ate, usuarioId, acao, entidade, buscaDebounced]);

  const usuariosQ = useQuery({
    queryKey: ['usuarios', 'log'],
    queryFn: () => callApi(() => usuariosApi.usuariosControllerFindAll({})),
  });

  const listaQ = useQuery({
    ...auditoriaListQuery({
      page,
      pageSize: TAMANHO_PAGINA,
      de: paraInstante(de),
      ate: paraInstante(ate, true),
      usuarioId: idDoTexto(usuarioId) ?? undefined,
      acao: (acao as AcaoLog) || undefined,
      entidade: (entidade as EntidadeLog) || undefined,
      busca: buscaDebounced || undefined,
    }),
    enabled: !periodoInvalido,
    placeholderData: previous => previous,
  });

  const opcoesUsuario = [
    { value: '', label: 'Todos' },
    ...(usuariosQ.data ?? []).map(usuario => ({
      value: String(usuario.id),
      label: usuario.nome,
    })),
  ];

  const limpar = () => {
    setDe('');
    setAte('');
    setUsuarioId('');
    setAcao('');
    setEntidade('');
    setBusca('');
  };

  const dados = listaQ.data;

  return (
    <PageLayout>
      <CabecalhoPagina
        title="Log de atividades"
        description="Quem fez o quê e quando no sistema: criações, edições, exclusões, entradas, saídas e arquivos. Só administradores veem esta tela, e os registros não podem ser alterados nem excluídos."
      />

      <Card padding="sm">
        <div className="app-section">
          <div className="app-filters">
            <Input
              label="De (data e hora)"
              type="datetime-local"
              value={de}
              max={ate || undefined}
              onChange={event => setDe(event.target.value)}
            />
            <Input
              label="Até (data e hora)"
              type="datetime-local"
              value={ate}
              min={de || undefined}
              onChange={event => setAte(event.target.value)}
            />
            <Select
              label="Usuário"
              value={usuarioId}
              options={opcoesUsuario}
              onChange={event => setUsuarioId(event.target.value)}
            />
            <Select
              label="Tipo de ação"
              value={acao}
              options={OPCOES_ACAO}
              onChange={event => setAcao(event.target.value)}
            />
            <Select
              label="Registro afetado"
              value={entidade}
              options={OPCOES_REGISTRO}
              onChange={event => setEntidade(event.target.value)}
            />
            <Input
              label="Buscar"
              placeholder="Nome do registro ou texto do resumo"
              value={busca}
              onChange={event => setBusca(event.target.value)}
            />
          </div>
          <div className="app-row">
            <Button
              variant="secondary"
              size="sm"
              disabled={!filtrado}
              onClick={limpar}
            >
              Limpar filtros
            </Button>
          </div>
        </div>
      </Card>

      {periodoInvalido ? (
        <InlineBanner tone="warning">
          A data inicial é depois da data final. Ajuste o período.
        </InlineBanner>
      ) : listaQ.isError && !dados ? (
        <ErrorState
          title="Não foi possível carregar o log"
          message={errorMessage(listaQ.error)}
          onRetry={() => listaQ.refetch()}
        />
      ) : (
        <>
          <Card padding="none">
            <DataTable
              caption="Log de atividades"
              columns={colunas}
              rows={dados?.items ?? []}
              rowKey="id"
              loading={listaQ.isLoading}
              loadingLabel="Carregando o log…"
              stickyFirstColumn={false}
              emptyState={
                <EmptyState
                  title="Nenhum registro encontrado"
                  description={
                    filtrado
                      ? 'Nenhuma ação corresponde aos filtros escolhidos.'
                      : 'Ainda não há ações registradas.'
                  }
                />
              }
            />
          </Card>
          {dados && dados.meta.totalItems > 0 && (
            <>
              <span className="app-hint">
                {dados.meta.totalItems}{' '}
                {dados.meta.totalItems === 1 ? 'registro' : 'registros'}, mais
                recentes primeiro.
              </span>
              <Pagination
                meta={dados.meta}
                disabled={listaQ.isFetching}
                onPageChange={setPage}
              />
            </>
          )}
        </>
      )}
    </PageLayout>
  );
}
