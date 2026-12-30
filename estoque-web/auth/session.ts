import { queryOptions, useQuery } from '@tanstack/react-query';
import { ApiError, callApi } from '../api/apiError';
import { authApi } from '../api/client';
import { Perfil } from '../api/generated';
import type { UsuarioLogadoDto } from '../api/generated';

/** Key of the signed-in usuário; `null` in the cache means "signed out". */
export const meKey = ['auth', 'me'] as const;

/**
 * Who is signed in: the session lives in an HttpOnly cookie the page cannot
 * read, so the only way to know is to ask the API. A 401 is not an error
 * here, it just means nobody is signed in (`null`).
 */
export const meQuery = queryOptions({
  queryKey: meKey,
  staleTime: 5 * 60 * 1000,
  retry: false,
  queryFn: async (): Promise<UsuarioLogadoDto | null> => {
    try {
      return await callApi(() => authApi.authControllerMe());
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        return null;
      }
      throw error;
    }
  },
});

export const PERFIL_LABEL: Record<Perfil, string> = {
  [Perfil.Admin]: 'Admin',
  [Perfil.Editor]: 'Editor',
  [Perfil.Visualizador]: 'Visualizador',
};

export interface Sessao {
  usuario: UsuarioLogadoDto | null;
  carregando: boolean;
  erro: boolean;
  /** Editor or Admin: can create and edit items, movements and cadastros. */
  podeEditar: boolean;
  ehAdmin: boolean;
}

/**
 * The signed-in usuário and what its profile allows. The permissions here
 * only decide what the screen shows or disables: the server enforces them on
 * every request anyway.
 */
export function useSessao(): Sessao {
  const meQ = useQuery(meQuery);
  const usuario = meQ.data ?? null;
  const perfil = usuario?.perfil;
  return {
    usuario,
    carregando: meQ.isLoading,
    erro: meQ.isError,
    podeEditar: perfil === Perfil.Editor || perfil === Perfil.Admin,
    ehAdmin: perfil === Perfil.Admin,
  };
}
