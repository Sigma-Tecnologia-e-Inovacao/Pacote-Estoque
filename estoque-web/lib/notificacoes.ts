import { useSyncExternalStore } from 'react';
import type { ItemResponseDto } from '../api/generated';
import { formatNumber, formatQuantity } from './format';

/**
 * The notifications of the system are the stock alerts it already raises: an
 * item whose balance is below its minimum. An alert is "no stock" when the
 * balance is zero. There is one notification per item and state; it stops
 * existing when the item is restocked or changes state.
 */
export type TipoNotificacao = 'ABAIXO_MINIMO' | 'SEM_ESTOQUE';

export const TIPO_NOTIFICACAO_LABEL: Record<TipoNotificacao, string> = {
  ABAIXO_MINIMO: 'Abaixo do mínimo',
  SEM_ESTOQUE: 'Sem estoque',
};

export interface Notificacao {
  /**
   * One notification per item AND state (`<itemId>:<tipo>`): going from "below the
   * minimum" to "no stock" is a new notification, unread, even if the first one was read.
   */
  id: string;
  tipo: TipoNotificacao;
  itemId: number;
  codigo: string;
  titulo: string;
  descricao: string;
  /** When the item last changed (its last movement or edit): when the alert came up. */
  data: Date;
}

export function paraNotificacao(item: ItemResponseDto): Notificacao {
  const semEstoque = item.quantidade <= 0;
  const tipo: TipoNotificacao = semEstoque ? 'SEM_ESTOQUE' : 'ABAIXO_MINIMO';
  return {
    id: `${item.id}:${tipo}`,
    tipo,
    itemId: item.id,
    codigo: item.codigo,
    titulo: `${TIPO_NOTIFICACAO_LABEL[tipo]} · ${item.codigo}`,
    descricao: `${item.descricao} — saldo ${formatQuantity(
      item.quantidade,
      item.unidade,
    )}${
      item.estoqueMinimo !== null
        ? `, mínimo ${formatNumber(item.estoqueMinimo)}`
        : ''
    }`,
    data: item.alteradoEm,
  };
}

/** Newest first; the code breaks ties so the order is stable. */
export function paraNotificacoes(
  itens: readonly ItemResponseDto[],
): Notificacao[] {
  return itens
    .map(paraNotificacao)
    .sort(
      (a, b) =>
        b.data.getTime() - a.data.getTime() || a.codigo.localeCompare(b.codigo),
    );
}

/** The single rule of "unread", used by the bell, its popover and the page. */
export const ehNaoLida = (
  notificacao: Notificacao,
  lidas: ReadonlySet<string>,
): boolean => !lidas.has(notificacao.id);

// ---- Which notifications were read (remembered in this browser) ----

const STORAGE_KEY = 'estoque.notificacoes.lidas';

function lerDoArmazenamento(): string[] {
  try {
    const bruto = window.localStorage.getItem(STORAGE_KEY);
    const lista: unknown = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lista)
      ? lista.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    // Private window / blocked storage: everything counts as unread.
    return [];
  }
}

function gravarNoArmazenamento(ids: string[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage unavailable: the read marks last only while the page is open.
  }
}

/**
 * One in-memory copy shared by everything that shows notifications, so
 * marking one as read updates the bell, the popover and the page at once
 * (and other tabs, through the `storage` event).
 */
let lidas: ReadonlySet<string> | null = null;
const ouvintes = new Set<() => void>();

function atual(): ReadonlySet<string> {
  lidas ??= new Set(lerDoArmazenamento());
  return lidas;
}

function definir(proximas: ReadonlySet<string>) {
  lidas = proximas;
  gravarNoArmazenamento([...proximas]);
  ouvintes.forEach(ouvinte => ouvinte());
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  const aoMudarEmOutraAba = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      lidas = null;
      ouvinte();
    }
  };
  window.addEventListener('storage', aoMudarEmOutraAba);
  return () => {
    ouvintes.delete(ouvinte);
    window.removeEventListener('storage', aoMudarEmOutraAba);
  };
}

export function marcarComoLidas(ids: readonly string[]) {
  const proximas = new Set(atual());
  const antes = proximas.size;
  ids.forEach(id => proximas.add(id));
  if (proximas.size !== antes) definir(proximas);
}

/**
 * Forgets the read marks of notifications that no longer exist (the item was
 * restocked): if the item falls below the minimum again it is a new alert and
 * comes back as unread.
 */
export function esquecerResolvidas(idsAtuais: readonly string[]) {
  const existentes = new Set(idsAtuais);
  const restantes = [...atual()].filter(id => existentes.has(id));
  if (restantes.length !== atual().size) definir(new Set(restantes));
}

export function useNotificacoesLidas(): ReadonlySet<string> {
  return useSyncExternalStore(assinar, atual, atual);
}

/** Test helper: forget the in-memory copy so the next read goes to the storage again. */
export function reiniciarNotificacoesLidas() {
  lidas = null;
}
