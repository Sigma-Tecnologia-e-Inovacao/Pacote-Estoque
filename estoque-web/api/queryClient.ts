import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { meKey } from '../auth/session';
import { ApiError } from './apiError';

/**
 * When the server says there is no valid session any more (expired, ended
 * elsewhere, usuário inactivated), the app forgets who was signed in: the
 * route guard then sends the visitor to the login screen.
 */
function aoFalhar(error: unknown) {
  if (
    error instanceof ApiError &&
    error.status === 401 &&
    error.code === 'NAO_AUTENTICADO'
  ) {
    queryClient.setQueryData(meKey, null);
  }
}

/**
 * Single shared TanStack Query client for the app. Server state (API
 * responses) always goes through this — no ad-hoc `useState`/`useEffect`
 * data fetching in pages/components.
 */
export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: aoFalhar }),
  mutationCache: new MutationCache({ onError: aoFalhar }),
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
