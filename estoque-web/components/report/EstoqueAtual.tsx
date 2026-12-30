import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InlineBanner,
  Spinner,
} from 'br-inova-design-system';
import { DataTable } from '../DataTable';
import { formatQuantity } from '../../lib/format';
import { ordenarLinhas } from '../../lib/ordenacao';
import type { Ordenacao } from '../../lib/ordenacao';
import type { FiltrosRelatorio } from '../../lib/relatorioFiltros';
import { filtrarPorSituacao, TEXTO_DA_SITUACAO } from '../../lib/report';
import type {
  FiltroSituacao,
  LinhaSituacao,
  ResumoDoEstoque,
  Situacao,
} from '../../lib/report';
import { colunasDaTabela, leitorDeOrdem } from '../../lib/tabela';
import type { ColunaApp } from '../../lib/tabela';
import { InfoTip } from '../InfoTip';
import { CategoriaSelect, ProdutoSelect } from '../selects';

/** Rows shown before "Ver todos" (the card never scrolls inside). */
export const LINHAS_INICIAIS = 7;

const CHIPS: { value: FiltroSituacao; label: string }[] = [
  { value: 'TODOS', label: 'Todos' },
  { value: 'ABAIXO', label: 'Abaixo do mínimo' },
  { value: 'ZERADOS', label: 'Zerados' },
  { value: 'NORMAIS', label: 'Normais' },
];

const SELO: Record<
  Situacao,
  { variant: 'danger' | 'warning' | 'success'; texto: string; ordem: number }
> = {
  ZERADO: { variant: 'danger', texto: TEXTO_DA_SITUACAO.ZERADO, ordem: 0 },
  ABAIXO: { variant: 'warning', texto: TEXTO_DA_SITUACAO.ABAIXO, ordem: 1 },
  NORMAL: { variant: 'success', texto: TEXTO_DA_SITUACAO.NORMAL, ordem: 2 },
};

const contagem = (resumo: ResumoDoEstoque | null, chip: FiltroSituacao) =>
  !resumo
    ? 0
    : chip === 'TODOS'
      ? resumo.total
      : chip === 'ABAIXO'
        ? resumo.abaixo
        : chip === 'ZERADOS'
          ? resumo.zerados
          : resumo.normais;

interface Props {
  linhas: LinhaSituacao[];
  resumo: ResumoDoEstoque | null;
  filtros: FiltrosRelatorio;
  onAlterarFiltros: (parcial: Partial<FiltrosRelatorio>) => void;
  carregando: boolean;
  erro?: string;
  onTentarDeNovo: () => void;
}

/**
 * The "Estoque atual" card: today's balance of every product as a table, the
 * ran-out ones first and then the smallest balance. Produto and categoria (the
 * page filters that describe a product) sit in its header; the quick filters
 * only cut the table. The table never scrolls inside: it shows the first rows
 * and a "Ver todos" button opens the rest.
 */
export function EstoqueAtual({
  linhas,
  resumo,
  filtros,
  onAlterarFiltros,
  carregando,
  erro,
  onTentarDeNovo,
}: Props) {
  const [chip, setChip] = useState<FiltroSituacao>('TODOS');
  const [verTodos, setVerTodos] = useState(false);
  const [ordem, setOrdem] = useState<Ordenacao | null>(null);

  // Each unit has its own scale (the bars compare balances of the same unit only).
  const maximoPorUnidade = useMemo(() => {
    const maximos = new Map<string, number>();
    for (const linha of linhas) {
      maximos.set(
        linha.unidade,
        Math.max(maximos.get(linha.unidade) ?? 0, linha.saldo),
      );
    }
    return maximos;
  }, [linhas]);

  const colunas: ColunaApp<LinhaSituacao>[] = [
    {
      key: 'produto',
      header: 'Produto',
      sortable: true,
      ordem: linha => linha.codigo,
      render: linha => (
        <div className="app-stack-1">
          <span className="app-code">{linha.codigo}</span>
          <span className="rel-descricao">{linha.descricao}</span>
        </div>
      ),
    },
    {
      key: 'saldo',
      header: 'Saldo',
      sortable: true,
      width: '38%',
      ordem: linha => linha.saldo,
      render: linha => {
        const maximo = maximoPorUnidade.get(linha.unidade) ?? 0;
        const percentual = maximo > 0 ? (linha.saldo / maximo) * 100 : 0;
        const tom = linha.situacao.toLowerCase();
        return (
          <div className="rel-saldo">
            <div className="rel-barra" aria-hidden="true">
              <div
                className={`rel-barra__valor rel-barra__valor--${tom}`}
                style={{ width: `${Math.max(percentual, 0)}%` }}
              />
            </div>
            <span className={`rel-saldo__valor rel-saldo__valor--${tom}`}>
              {formatQuantity(linha.saldo, linha.unidade)}
            </span>
          </div>
        );
      },
    },
    {
      key: 'situacao',
      header: 'Situação',
      sortable: true,
      ordem: linha => SELO[linha.situacao].ordem,
      render: linha => (
        <Badge variant={SELO[linha.situacao].variant}>
          {SELO[linha.situacao].texto}
        </Badge>
      ),
    },
    {
      key: 'acoes',
      header: 'Ações',
      hideHeader: true,
      align: 'right',
      render: linha => (
        <Link
          className="rel-link"
          to={`/itens/${linha.id}/historico`}
          aria-label={`Abrir item ${linha.codigo}`}
        >
          Abrir item
        </Link>
      ),
    },
  ];

  const filtradas = filtrarPorSituacao(linhas, chip);
  const ordenadas = ordenarLinhas(filtradas, ordem, leitorDeOrdem(colunas));
  const visiveis = verTodos ? ordenadas : ordenadas.slice(0, LINHAS_INICIAIS);
  const comFiltroDeProduto =
    filtros.itemId !== null || filtros.categoriaId !== null;

  const vazio = () => {
    if (chip === 'ABAIXO') {
      return (
        <EmptyState
          title="Tudo certo: nenhum produto abaixo do estoque mínimo."
          description="Só entram aqui os produtos com estoque mínimo definido."
        />
      );
    }
    if (chip !== 'TODOS') {
      return (
        <EmptyState
          title={
            chip === 'ZERADOS'
              ? 'Nenhum produto zerado.'
              : 'Nenhum produto com estoque normal.'
          }
          action={
            <Button variant="secondary" onClick={() => setChip('TODOS')}>
              Ver todos os produtos
            </Button>
          }
        />
      );
    }
    return (
      <EmptyState
        title="Nenhum produto no estoque"
        description={
          comFiltroDeProduto
            ? 'Não há produtos com o produto e a categoria escolhidos.'
            : 'Cadastre itens para ver o estoque aqui.'
        }
        action={
          comFiltroDeProduto ? (
            <Button
              variant="secondary"
              onClick={() =>
                onAlterarFiltros({ itemId: null, categoriaId: null })
              }
            >
              Limpar filtros
            </Button>
          ) : undefined
        }
      />
    );
  };

  return (
    <Card
      padding="none"
      className="rel-card"
      aria-labelledby="relatorio-estoque"
    >
      <div className="rel-card__cab">
        <div className="rel-card__topo">
          <div className="rel-titulo">
            <h2 id="relatorio-estoque" className="rel-h2">
              Estoque atual
            </h2>
            <p className="rel-sub">
              Saldo de hoje. Os produtos com menos estoque aparecem primeiro.
              <InfoTip
                rotulo="Sobre o estoque atual"
                texto="Mostra o saldo de cada produto neste momento; produtos baixados não aparecem. Produto e categoria também valem para as movimentações abaixo; período, projeto, localização e nota fiscal não alteram esta tabela."
              />
            </p>
          </div>
          <div className="rel-controles">
            <div className="rel-campo rel-campo--busca">
              <ProdutoSelect
                label="Produto"
                placeholder="Buscar por código ou nome"
                value={filtros.itemId}
                onChange={escolhido => onAlterarFiltros({ itemId: escolhido })}
              />
            </div>
            <div className="rel-campo rel-campo--categoria">
              <CategoriaSelect
                criar={false}
                placeholder="Todas as categorias"
                value={filtros.categoriaId}
                onChange={escolhido =>
                  onAlterarFiltros({ categoriaId: escolhido })
                }
              />
            </div>
          </div>
        </div>

        <InlineBanner tone="info">
          Só produtos com estoque mínimo definido geram alerta e notificação.
        </InlineBanner>

        <div
          className="rel-chips"
          role="group"
          aria-label="Filtrar por situação"
        >
          {CHIPS.map(opcao => (
            <button
              key={opcao.value}
              type="button"
              className={`rel-chip${chip === opcao.value ? ' rel-chip--on' : ''}`}
              aria-pressed={chip === opcao.value}
              onClick={() => {
                setChip(opcao.value);
                setVerTodos(false);
              }}
            >
              {opcao.label}
              <span className="rel-chip__conta">
                {contagem(resumo, opcao.value)}
              </span>
            </button>
          ))}
        </div>
      </div>

      {carregando && <Spinner size="lg" label="Carregando o estoque…" />}
      {erro && !carregando && linhas.length === 0 ? (
        <ErrorState
          title="Não foi possível carregar o estoque"
          message={erro}
          onRetry={onTentarDeNovo}
        />
      ) : (
        !carregando && (
          <>
            <div className="rel-tabela">
              <DataTable
                caption="Estoque atual por produto"
                columns={colunasDaTabela(colunas)}
                rows={visiveis}
                rowKey="id"
                stickyFirstColumn={false}
                sort={ordem}
                onSortChange={setOrdem}
                emptyState={vazio()}
              />
            </div>
            <div className="rel-rodape">
              <span className="rel-sub">
                Mostrando {visiveis.length} de {ordenadas.length}{' '}
                {ordenadas.length === 1 ? 'produto' : 'produtos'}
              </span>
              <div className="rel-rodape__acoes">
                {ordenadas.length > LINHAS_INICIAIS && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-expanded={verTodos}
                    onClick={() => setVerTodos(valor => !valor)}
                  >
                    {verTodos
                      ? 'Mostrar menos'
                      : `Ver todos os ${ordenadas.length}`}
                  </Button>
                )}
              </div>
            </div>
          </>
        )
      )}
    </Card>
  );
}
