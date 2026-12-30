import { useCallback, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { notificacoesQuery } from '../api/queries';
import {
  ehNaoLida,
  esquecerResolvidas,
  marcarComoLidas,
  paraNotificacoes,
  useNotificacoesLidas,
} from '../lib/notificacoes';

/** How often the alerts are asked for again while the app is open (new alerts show up by themselves). */
const ATUALIZA_A_CADA_MS = 60_000;

/**
 * The only source of the notifications: the bell, its popover, the sidebar
 * and the notifications page all read from here, so the counter, the list
 * and the page can never disagree. Unread = not marked as read; the counter
 * is the number of unread ones of the SAME list that is shown.
 */
export function useNotificacoes() {
  const alertasQ = useQuery({
    ...notificacoesQuery,
    refetchInterval: ATUALIZA_A_CADA_MS,
    refetchOnWindowFocus: true,
  });
  const lidas = useNotificacoesLidas();

  const itens = alertasQ.data;
  const notificacoes = useMemo(() => paraNotificacoes(itens ?? []), [itens]);
  const naoLidas = useMemo(
    () => notificacoes.filter(n => ehNaoLida(n, lidas)),
    [notificacoes, lidas],
  );

  // A resolved alert (restocked, or in another state now) is forgotten, so a new one is unread.
  useEffect(() => {
    if (itens) esquecerResolvidas(notificacoes.map(n => n.id));
  }, [itens, notificacoes]);

  const marcarComoLida = useCallback((id: string) => marcarComoLidas([id]), []);
  const marcarTodasComoLidas = useCallback(
    () => marcarComoLidas(notificacoes.map(n => n.id)),
    [notificacoes],
  );

  return {
    notificacoes,
    lidas,
    /** How many are unread (0 while loading or on error: no badge). */
    totalNaoLidas: naoLidas.length,
    isLoading: alertasQ.isLoading,
    isError: alertasQ.isError,
    error: alertasQ.error,
    refetch: alertasQ.refetch,
    marcarComoLida,
    marcarTodasComoLidas,
  };
}
