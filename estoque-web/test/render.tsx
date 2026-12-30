import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { UsuarioLogadoDto } from '../api/generated';
import { meKey } from '../auth/session';
import { AvisosProvider } from '../components/Avisos';
import { makeLogado } from './fixtures';

/**
 * Renders a screen the way the app does (TanStack Query + router), with a
 * fresh query client per test and no retries, so a failing call fails the
 * test at once instead of after the production retry.
 */
export function renderWithProviders(
  ui: ReactElement,
  {
    route = '/',
    queryClient,
    usuario = makeLogado(),
  }: {
    route?: string;
    queryClient?: QueryClient;
    /** Who is signed in (an administrator by default); `null` for nobody. */
    usuario?: UsuarioLogadoDto | null;
  } = {},
) {
  const client =
    queryClient ??
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

  // The session is cached like in the app, so nothing asks the API who is signed in.
  client.setQueryData(meKey, usuario);

  return {
    queryClient: client,
    ...render(
      <QueryClientProvider client={client}>
        <AvisosProvider>
          <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
        </AvisosProvider>
      </QueryClientProvider>,
    ),
  };
}
