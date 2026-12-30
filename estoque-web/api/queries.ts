import { queryOptions } from '@tanstack/react-query';
import { callApi } from './apiError';
import {
  auditoriaApi,
  categoriasApi,
  fabricantesApi,
  itensApi,
  localizacoesApi,
  localTiposApi,
  movimentacoesApi,
  projetosApi,
  unidadesApi,
  usuariosApi,
} from './client';
import type {
  AuditoriaControllerListarRequest,
  ItemResponseDto,
  ItensControllerListRequest,
  ItensControllerSaldosRequest,
  MovimentacoesControllerListarRequest,
  OrdemMovimentacao,
  MovimentacoesControllerResumoRequest,
} from './generated';

/**
 * How long the lists that rarely change are kept before they are asked for
 * again. Every change goes through an `invalidateQueries` of the same key (the
 * cadastro screens, the creation in the selects, the movements), so a change is
 * never shown late; this is only the maximum validity.
 */
const VALIDADE_DOS_CADASTROS_MS = 5 * 60 * 1000;

/** The alerts change with every movement (which invalidates them); this bounds the rest. */
const VALIDADE_DOS_ALERTAS_MS = 30 * 1000;

/**
 * Query keys and query options shared by the screens. Every key of an item
 * starts with `['itens']`, so invalidating that prefix after a movement
 * refreshes the list, the detail and the history in one call.
 */
export const itensKey = ['itens'] as const;

export const itemQuery = (id: number) =>
  queryOptions({
    queryKey: [...itensKey, 'detail', id],
    queryFn: () => callApi(() => itensApi.itensControllerFindById({ id })),
  });

/**
 * Where an item's stock is: the addresses that hold some of it (path, quantity, volume). Lives under `itensKey`, so any
 * mutation that invalidates the items (a movement, an edit of the item's local) refreshes it too.
 */
export const enderecosDoItemQuery = (itemId: number) =>
  queryOptions({
    queryKey: [...itensKey, 'enderecos', itemId],
    queryFn: () =>
      callApi(() => itensApi.itemEnderecosControllerListarDoItem({ id: itemId })),
  });

/** The items linked to a projeto with their quantity IN it (derived from its movements by the API). */
export const projetoItensQuery = (projetoId: number) =>
  queryOptions({
    queryKey: [...itensKey, 'projeto', projetoId],
    queryFn: () =>
      callApi(() => projetosApi.projetoItensControllerListar({ projetoId })),
  });

/**
 * The emitentes (cnpj and name) of the imported NF-e: the options of the "Fornecedor" filter of the item list. Lives under
 * `itensKey`, so importing a NF-e (which invalidates the items) refreshes it.
 */
export const fornecedoresDasNotasQuery = queryOptions({
  queryKey: [...itensKey, 'fornecedores'],
  queryFn: () => callApi(() => itensApi.itensControllerFornecedores()),
});

export const itensListQuery = (filtros: ItensControllerListRequest) =>
  queryOptions({
    queryKey: [...itensKey, 'list', filtros],
    queryFn: () => callApi(() => itensApi.itensControllerList(filtros)),
  });

/** Sort of a list the server sorts: the column (a key of the API) and the direction. */
export interface OrdemDaLista<K extends string> {
  key: K;
  direction: 'asc' | 'desc';
}

export const historicoQuery = (
  id: number,
  page: number,
  ordem?: OrdemDaLista<OrdemMovimentacao> | null,
) =>
  queryOptions({
    queryKey: [...itensKey, 'historico', id, page, ordem ?? null],
    queryFn: () =>
      callApi(() =>
        itensApi.itemMovimentacoesControllerListarDoItem({
          id,
          page,
          pageSize: 20,
          ...(ordem ? { ordenarPor: ordem.key, direcao: ordem.direction } : {}),
        }),
      ),
  });

export const categoriasQuery = queryOptions({
  queryKey: ['categorias', 'ativas'],
  staleTime: VALIDADE_DOS_CADASTROS_MS,
  queryFn: () =>
    callApi(() => categoriasApi.categoriasControllerFindAll({ ativo: true })),
});

/**
 * Every key of the projetos starts with this: the lists of the cadastro (with the "Em uso" count of
 * items and movements) and the selects. A change of links or movements invalidates the prefix.
 */
export const projetosKey = ['projetos'] as const;

export const projetosQuery = queryOptions({
  queryKey: ['projetos', 'ativos'],
  staleTime: VALIDADE_DOS_CADASTROS_MS,
  queryFn: () =>
    callApi(() => projetosApi.projetosControllerFindAll({ ativo: true })),
});

/** Every key of a movimentação report starts with this, to invalidate them together. */
export const movimentacoesKey = ['movimentacoes'] as const;

export const resumoQuery = (params: MovimentacoesControllerResumoRequest) =>
  queryOptions({
    queryKey: [...movimentacoesKey, 'resumo', params],
    queryFn: () =>
      callApi(() => movimentacoesApi.movimentacoesControllerResumo(params)),
  });

/** Lists feeding the selection fields: only the active records. */
export const localizacoesQuery = queryOptions({
  queryKey: ['localizacoes', 'ativas'],
  staleTime: VALIDADE_DOS_CADASTROS_MS,
  queryFn: () =>
    callApi(() =>
      localizacoesApi.localizacoesControllerFindAll({ ativo: true }),
    ),
});

export const unidadesQuery = queryOptions({
  queryKey: ['unidades', 'ativas'],
  staleTime: VALIDADE_DOS_CADASTROS_MS,
  queryFn: () =>
    callApi(() => unidadesApi.unidadesControllerFindAll({ ativo: true })),
});

export const fabricantesQuery = queryOptions({
  queryKey: ['fabricantes', 'ativos'],
  staleTime: VALIDADE_DOS_CADASTROS_MS,
  queryFn: () =>
    callApi(() => fabricantesApi.fabricantesControllerFindAll({ ativo: true })),
});

/** Active usuários (id and name only) for the "Responsável" field of entradas and saídas. */
export const responsaveisQuery = queryOptions({
  queryKey: ['usuarios', 'responsaveis'],
  queryFn: () => callApi(() => usuariosApi.usuariosControllerResponsaveis()),
});

/** Current stock of every active item (the stock charts of the report). */
export const saldosQuery = (params: ItensControllerSaldosRequest) =>
  queryOptions({
    queryKey: [...itensKey, 'saldos', params],
    queryFn: () => callApi(() => itensApi.itensControllerSaldos(params)),
  });

/** The activity log (admin only). The page asks again every time it opens. */
export const auditoriaKey = ['auditoria'] as const;

export const auditoriaListQuery = (params: AuditoriaControllerListarRequest) =>
  queryOptions({
    queryKey: [...auditoriaKey, 'lista', params],
    queryFn: () =>
      callApi(() => auditoriaApi.auditoriaControllerListar(params)),
  });

/** Movements of the report filters (the items moved on a date). */
export const movimentacoesListQuery = (
  params: MovimentacoesControllerListarRequest,
) =>
  queryOptions({
    queryKey: [...movimentacoesKey, 'lista', params],
    queryFn: () =>
      callApi(() => movimentacoesApi.movimentacoesControllerListar(params)),
  });

/** Biggest page the API serves; the alerts are read page by page until there are no more. */
const PAGINA_MAXIMA = 100;
const LIMITE_DE_PAGINAS = 20;

/**
 * Every item below its minimum stock: the system's alerts. One query shared by
 * the bell, the sidebar and the notifications page, under the items key so any
 * movement or edit refreshes it.
 */
export const notificacoesQuery = queryOptions({
  queryKey: [...itensKey, 'notificacoes'],
  staleTime: VALIDADE_DOS_ALERTAS_MS,
  queryFn: async () => {
    const itens: ItemResponseDto[] = [];
    for (let page = 1; page <= LIMITE_DE_PAGINAS; page++) {
      const resposta = await callApi(() =>
        itensApi.itensControllerList({
          abaixoDoMinimo: true,
          page,
          pageSize: PAGINA_MAXIMA,
        }),
      );
      itens.push(...resposta.items);
      if (page >= resposta.meta.totalPages) break;
    }
    return itens;
  },
});

/** Chave comum da árvore de locais e dos tipos: invalidar `['locais']` atualiza as duas. */
export const locaisKey = ['locais'] as const;

export const arvoreDeLocaisQuery = (incluirInativos: boolean) =>
  queryOptions({
    queryKey: [...locaisKey, 'arvore', incluirInativos],
    queryFn: () =>
      callApi(() =>
        localizacoesApi.localizacoesControllerArvore({ incluirInativos }),
      ),
  });

export const tiposDeLocalQuery = (incluirInativos: boolean) =>
  queryOptions({
    queryKey: [...locaisKey, 'tipos', incluirInativos],
    queryFn: () =>
      callApi(() =>
        localTiposApi.localTiposControllerFindAll({ incluirInativos }),
      ),
  });
