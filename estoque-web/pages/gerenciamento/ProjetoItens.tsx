import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  EmptyState,
  ErrorState,
  InlineBanner,
} from 'br-inova-design-system';
import { DataTable } from '../../components/DataTable';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { projetosApi } from '../../api/client';
import { StatusItem } from '../../api/generated';
import type { ItemResponseDto } from '../../api/generated';
import { itensKey, projetoItensQuery, projetosKey } from '../../api/queries';
import { useSessao } from '../../auth/session';
import { AppIcon } from '../../components/AppIcon';
import { Ausente } from '../../components/Ausente';
import { DialogoModal } from '../../components/DialogoModal';
import { ItemPicker } from '../../components/ItemPicker';
import { LancamentoForm } from '../../components/LancamentoForm';
import { MenuPopover } from '../../components/MenuPopover';
import type { ItemDeMenu } from '../../components/MenuPopover';
import { useAvisos } from '../../hooks/useAvisos';
import {
  formatMoney,
  formatNumber,
  formatQuantity,
  temValor,
} from '../../lib/format';
import { ordenarLinhas } from '../../lib/ordenacao';
import type { Ordenacao } from '../../lib/ordenacao';
import { leitorDeOrdem } from '../../lib/tabela';
import type { ColunaApp } from '../../lib/tabela';

export interface ProjetoDoPainel {
  id: number;
  codigo: string;
  nome: string;
}

/**
 * An item of the projeto with its quantity IN the projeto and the value of that quantity
 * (both derived by the API from the movements of that item in that projeto).
 */
type LinhaItem = ItemResponseDto & {
  quantidadeNoProjeto: number;
  valorTotalNoProjeto: number | null;
};

type Movimento = { tipo: 'ENTRADA' | 'SAIDA'; linha: LinhaItem };

/**
 * The items linked to one projeto, in the style of the by-date table of the report (it
 * opens under the clicked projeto): each item with the quantity it has in this projeto and
 * the value per unit and in total. Like the item list, pressing a row opens a menu with the
 * actions (history, entrada, saída, unlink). The status of the item in the main stock
 * (below the minimum, no stock...) is NOT shown here: it belongs to the item list. The
 * quantity is never computed or stored here: it is what the API derives from the movements
 * of that item in that projeto, and it is refetched after every change.
 */
export function ProjetoItens({ projeto }: { projeto: ProjetoDoPainel }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { avisar } = useAvisos();
  const { podeEditar } = useSessao();
  const [aberto, setAberto] = useState<{
    linha: LinhaItem;
    el: HTMLElement;
    x: number;
  } | null>(null);
  const [movimento, setMovimento] = useState<Movimento | null>(null);
  const [vinculando, setVinculando] = useState(false);
  const [ordem, setOrdem] = useState<Ordenacao | null>(null);

  const itensQ = useQuery({
    ...projetoItensQuery(projeto.id),
    placeholderData: previous => previous,
  });

  const desvincular = useMutation({
    mutationFn: (linha: LinhaItem) =>
      callApi(() =>
        projetosApi.projetoItensControllerDesvincular({
          projetoId: projeto.id,
          itemId: linha.id,
        }),
      ),
    onSuccess: async (_, linha) => {
      avisar({
        tom: 'success',
        texto: `${linha.codigo} foi desvinculado do projeto ${projeto.codigo}.`,
      });
      await queryClient.invalidateQueries({ queryKey: itensKey });
      await queryClient.invalidateQueries({ queryKey: projetosKey });
    },
    onError: async error => {
      const bloqueado =
        error instanceof ApiError && error.code === 'QUANTIDADE_NO_PROJETO';
      avisar({
        tom: bloqueado ? 'warning' : 'danger',
        texto: errorMessage(error),
      });
      // The quantity on screen may be stale (someone else moved the item).
      await queryClient.invalidateQueries({ queryKey: itensKey });
    },
  });

  const tentarDesvincular = (linha: LinhaItem) => {
    if (linha.quantidadeNoProjeto > 0) {
      avisar({
        tom: 'warning',
        texto: `${linha.codigo} ainda tem ${formatQuantity(linha.quantidadeNoProjeto, linha.unidade)} neste projeto. Zere a quantidade com uma saída antes de desvincular.`,
      });
      return;
    }
    desvincular.mutate(linha);
  };

  const linhas: LinhaItem[] = (itensQ.data ?? []).map(entrada => ({
    ...entrada.item,
    quantidadeNoProjeto: entrada.quantidadeNoProjeto,
    valorTotalNoProjeto: entrada.valorTotalNoProjeto,
  }));

  const colunas: ColunaApp<LinhaItem>[] = [
    {
      key: 'codigo',
      header: 'Código',
      sortable: true,
      ordem: item => item.codigo,
      render: item => (
        <Link className="app-link app-code" to={`/itens/${item.id}/historico`}>
          {item.codigo}
        </Link>
      ),
    },
    {
      key: 'descricao',
      header: 'Descrição',
      sortable: true,
      ordem: item => item.descricao,
      render: item => (
        <div className="app-stack-1">
          <span className="app-descricao">{item.descricao}</span>
          {item.np && <span className="app-muted">NP {item.np}</span>}
        </div>
      ),
    },
    {
      key: 'categoria',
      header: 'Categoria',
      sortable: true,
      ordem: item => item.categoria.nome,
      render: item => item.categoria.nome,
    },
    {
      key: 'localizacao',
      header: 'Localização',
      sortable: true,
      ordem: item => item.localizacao,
      render: item => item.localizacao ?? <Ausente />,
    },
    {
      key: 'quantidadeNoProjeto',
      header: 'Qtde. no projeto',
      align: 'right',
      sortable: true,
      ordem: item => item.quantidadeNoProjeto,
      render: item => (
        <span className="app-strong">
          {formatQuantity(item.quantidadeNoProjeto, item.unidade)}
        </span>
      ),
    },
    {
      key: 'valorUnitario',
      header: 'Valor por unidade',
      align: 'right',
      sortable: true,
      ordem: item => item.valorUnitario,
      render: item =>
        temValor(item.valorUnitario) ? (
          formatMoney(item.valorUnitario)
        ) : (
          <Ausente />
        ),
    },
    {
      key: 'valorTotalNoProjeto',
      header: 'Valor total',
      align: 'right',
      sortable: true,
      ordem: item => item.valorTotalNoProjeto,
      render: item =>
        temValor(item.valorTotalNoProjeto) ? (
          <span className="app-strong">
            {formatMoney(item.valorTotalNoProjeto)}
          </span>
        ) : (
          <Ausente />
        ),
    },
  ];
  // Sum of the values of the items (those without a value count as zero).
  const totalDoProjeto = linhas.reduce(
    (soma, linha) => soma + (linha.valorTotalNoProjeto ?? 0),
    0,
  );
  const ordenadas = ordenarLinhas(linhas, ordem, leitorDeOrdem(colunas));

  // The menu of the pressed row: the same one-click choices of the item list.
  const itensDoMenu: ItemDeMenu[] = [];
  if (aberto) {
    const { linha } = aberto;
    const baixado = linha.status === StatusItem.Baixado;
    itensDoMenu.push({
      key: 'historico',
      label: 'Histórico',
      descricao: 'Entradas e saídas do item',
      icone: <AppIcon name="clock" size={20} />,
      onSelect: () => navigate(`/itens/${linha.id}/historico`),
    });
    if (podeEditar) {
      itensDoMenu.push(
        {
          key: 'entrada',
          label: 'Entrada',
          descricao: baixado
            ? 'Item baixado não aceita entrada nem saída'
            : 'Alocar do estoque principal ao projeto',
          icone: <AppIcon name="arrow-down-tray" size={20} />,
          desabilitado: baixado,
          separador: true,
          onSelect: () => setMovimento({ tipo: 'ENTRADA', linha }),
        },
        {
          key: 'saida',
          label: 'Saída',
          descricao: baixado
            ? 'Item baixado não aceita entrada nem saída'
            : 'Tirar do projeto, devolvendo ou não ao estoque',
          icone: <AppIcon name="arrow-up-tray" size={20} />,
          desabilitado: baixado,
          onSelect: () => setMovimento({ tipo: 'SAIDA', linha }),
        },
        {
          key: 'desvincular',
          label: 'Desvincular',
          descricao: 'Retirar o item deste projeto (só com quantidade zero)',
          icone: <AppIcon name="trash" size={20} />,
          perigo: true,
          separador: true,
          onSelect: () => tentarDesvincular(linha),
        },
      );
    }
  }

  return (
    <div className="app-section">
      <div className="app-row app-row--between">
        <h4 className="app-h3">
          Itens do projeto {projeto.codigo} — {projeto.nome}
        </h4>
        {podeEditar && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setVinculando(true)}
          >
            Vincular item
          </Button>
        )}
      </div>

      {itensQ.isError && !itensQ.data ? (
        <ErrorState
          title="Não foi possível carregar os itens do projeto"
          message={errorMessage(itensQ.error)}
          onRetry={() => itensQ.refetch()}
        />
      ) : (
        <>
          <DataTable
            caption={`Itens do projeto ${projeto.codigo}`}
            columns={colunas}
            rows={ordenadas}
            rowKey="id"
            sort={ordem}
            onSortChange={setOrdem}
            loading={itensQ.isLoading}
            loadingLabel="Carregando itens do projeto…"
            stickyFirstColumn={false}
            onRowClick={(linha, event) => {
              const el = event.currentTarget;
              const x =
                'clientX' in event
                  ? event.clientX
                  : el.getBoundingClientRect().left + 24;
              setAberto(atual =>
                atual?.linha.id === linha.id ? null : { linha, el, x },
              );
            }}
            emptyState={
              <EmptyState
                title="Nenhum item vinculado a este projeto"
                description={
                  podeEditar
                    ? 'Use “Vincular item” para escolher os itens do projeto. As quantidades vêm das entradas e saídas feitas aqui.'
                    : 'Ainda não há itens vinculados a este projeto.'
                }
              />
            }
          />
          {linhas.length > 0 && (
            <div className="app-total-projeto">
              <span className="app-label">Total do projeto</span>
              <span className="app-strong">{formatMoney(totalDoProjeto)}</span>
            </div>
          )}
          <span className="app-hint">
            O projeto tem estoque próprio: a entrada tira a quantidade do
            estoque principal do item e passa para o projeto; a saída pode
            devolvê-la ao estoque principal ou tirá-la de vez. A quantidade de
            cada item é o que entrou menos o que saiu dele neste projeto;
            movimentações do mesmo item em outros projetos, ou sem projeto, não
            entram. Clique num item para ver as ações.
          </span>
        </>
      )}

      <MenuPopover
        // A new key per item: the focus and the position restart for each one.
        key={aberto?.linha.id ?? 'nenhum'}
        open={!!aberto}
        anchor={aberto?.el ?? null}
        anchorX={aberto?.x}
        onClose={() => setAberto(null)}
        ariaLabel={
          aberto ? `Ações do item ${aberto.linha.codigo}` : 'Ações do item'
        }
        cabecalho={
          aberto && (
            <>
              <span className="app-strong">{aberto.linha.codigo}</span>
              <span className="app-descricao">{aberto.linha.descricao}</span>
              <span className="app-hint">
                No projeto{' '}
                {formatQuantity(
                  aberto.linha.quantidadeNoProjeto,
                  aberto.linha.unidade,
                )}{' '}
                · estoque principal{' '}
                {formatQuantity(aberto.linha.quantidade, aberto.linha.unidade)}
                {aberto.linha.volume > 0
                  ? ` · ${formatNumber(aberto.linha.volume)} vol.`
                  : ''}
              </span>
            </>
          )
        }
        itens={itensDoMenu}
      />

      {movimento && (
        <DialogoModal
          larga
          titulo={
            movimento.tipo === 'ENTRADA'
              ? 'Entrada no projeto'
              : 'Saída do projeto'
          }
          onFechar={() => setMovimento(null)}
        >
          <LancamentoForm
            tipo={movimento.tipo}
            incorporado={{
              itemId: movimento.linha.id,
              projeto,
              quantidadeNoProjeto: movimento.linha.quantidadeNoProjeto,
              onConcluir: () => setMovimento(null),
              onCancelar: () => setMovimento(null),
            }}
          />
        </DialogoModal>
      )}

      {vinculando && (
        <VincularItens
          projeto={projeto}
          jaVinculados={linhas.map(linha => linha.id)}
          onFechar={() => setVinculando(false)}
          onVinculado={() => setVinculando(false)}
        />
      )}
    </div>
  );
}

/**
 * Popup to link several existing items to the projeto at once: each chosen item goes to a
 * list below, from which it can be taken out one by one, and "Vincular" links the whole
 * list (all or nothing). Linking creates no movement.
 */
function VincularItens({
  projeto,
  jaVinculados,
  onFechar,
  onVinculado,
}: {
  projeto: ProjetoDoPainel;
  /** Ids of the items already in this projeto (the same item may be in several projetos, but only once in each). */
  jaVinculados: number[];
  onFechar: () => void;
  onVinculado: () => void;
}) {
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const [lista, setLista] = useState<ItemResponseDto[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  // A new key empties the search box after each choice, ready for the next item.
  const [chaveDaBusca, setChaveDaBusca] = useState(0);
  const [enviado, setEnviado] = useState(false);

  const vincular = useMutation({
    mutationFn: (itens: ItemResponseDto[]) =>
      callApi(() =>
        projetosApi.projetoItensControllerVincular({
          projetoId: projeto.id,
          vincularItensDto: { itemIds: itens.map(item => item.id) },
        }),
      ),
    onSuccess: async itens => {
      avisar({
        tom: 'success',
        texto:
          itens.length === 1
            ? `${itens[0].codigo} foi vinculado ao projeto ${projeto.codigo}.`
            : `${itens.length} itens foram vinculados ao projeto ${projeto.codigo}.`,
      });
      await queryClient.invalidateQueries({ queryKey: itensKey });
      await queryClient.invalidateQueries({ queryKey: projetosKey });
      onVinculado();
    },
  });

  const escolher = (item: ItemResponseDto) => {
    vincular.reset();
    setChaveDaBusca(n => n + 1);
    if (jaVinculados.includes(item.id)) {
      setAviso(`${item.codigo} já está vinculado a este projeto.`);
    } else if (lista.some(atual => atual.id === item.id)) {
      setAviso(`${item.codigo} já está na lista.`);
    } else {
      setAviso(null);
      setLista(atual => [...atual, item]);
    }
  };

  const remover = (id: number) => {
    vincular.reset();
    setAviso(null);
    setLista(atual => atual.filter(item => item.id !== id));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (lista.length === 0) return;
    vincular.mutate(lista);
  };

  return (
    <DialogoModal
      titulo="Vincular itens"
      onFechar={onFechar}
      ocupado={vincular.isPending}
    >
      <form className="app-dialog__body" onSubmit={submit} noValidate>
        <h3 className="app-h3">Vincular itens ao projeto {projeto.codigo}</h3>
        <span className="app-hint">
          Só associa os itens ao projeto: não cria entrada nem saída. A
          quantidade de cada um no projeto passa a existir com as entradas
          feitas depois. O mesmo item pode estar em vários projetos, cada um com
          a sua quantidade.
        </span>
        {vincular.isError && (
          <InlineBanner tone="danger">
            {errorMessage(vincular.error)}
          </InlineBanner>
        )}
        <ItemPicker
          key={chaveDaBusca}
          onSelect={escolher}
          error={enviado && lista.length === 0 ? 'Escolha um item.' : undefined}
        />
        {aviso && <InlineBanner tone="warning">{aviso}</InlineBanner>}
        <div className="app-stack-1">
          <span className="app-label">Itens a vincular ({lista.length})</span>
          {lista.length === 0 ? (
            <span className="app-hint">
              Os itens escolhidos aparecem aqui antes de vincular.
            </span>
          ) : (
            <ul className="app-lista-itens" aria-label="Itens a vincular">
              {lista.map(item => (
                <li key={item.id} className="app-lista-itens__item">
                  <span className="app-lista-itens__texto">
                    <span className="app-code">{item.codigo}</span>{' '}
                    <span className="app-descricao">{item.descricao}</span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remover ${item.codigo} da lista`}
                    disabled={vincular.isPending}
                    onClick={() => remover(item.id)}
                  >
                    Remover
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="app-actions">
          <Button
            type="button"
            variant="ghost"
            onClick={onFechar}
            disabled={vincular.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            loading={vincular.isPending}
            disabled={lista.length === 0}
          >
            {lista.length > 1 ? `Vincular ${lista.length} itens` : 'Vincular'}
          </Button>
        </div>
      </form>
    </DialogoModal>
  );
}
