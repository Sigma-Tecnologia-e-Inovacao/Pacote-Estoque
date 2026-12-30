import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CategoriaSelect } from '../components/selects';
import { renderWithProviders } from '../test/render';
import {
  categoriasQuery,
  fabricantesQuery,
  localizacoesQuery,
  notificacoesQuery,
  projetosQuery,
  unidadesQuery,
} from './queries';

const api = vi.hoisted(() => ({
  itensApi: { itensControllerList: vi.fn() },
  categoriasApi: {
    categoriasControllerFindAll: vi.fn(),
    categoriasControllerCreate: vi.fn(),
  },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  unidadesApi: { unidadesControllerFindAll: vi.fn() },
  fabricantesApi: { fabricantesControllerFindAll: vi.fn() },
}));
vi.mock('./client', () => api);

const MINUTO = 60 * 1000;

const novoCliente = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

describe('cache das listas que quase não mudam', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'Eletrônica', ativo: true },
    ]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 0 },
    });
  });

  it.each([
    ['categorias', categoriasQuery],
    ['projetos', projetosQuery],
    ['localizações', localizacoesQuery],
    ['unidades', unidadesQuery],
    ['fabricantes', fabricantesQuery],
  ])('%s are kept for a few minutes (a maximum validity)', (_, consulta) => {
    expect(consulta.staleTime).toBeGreaterThanOrEqual(MINUTO);
    expect(consulta.staleTime).toBeLessThanOrEqual(10 * MINUTO);
  });

  it('the alerts (items below the minimum) have a short validity: they change with the movements', () => {
    expect(notificacoesQuery.staleTime).toBeGreaterThan(0);
    expect(notificacoesQuery.staleTime).toBeLessThanOrEqual(MINUTO);
  });

  it('navigating again does not ask for the categories again while they are valid', async () => {
    const client = novoCliente();
    function Tela() {
      const q = useQuery(categoriasQuery);
      return <span>{q.data ? `${q.data.length} categorias` : '…'}</span>;
    }
    const montar = () =>
      render(
        <QueryClientProvider client={client}>
          <Tela />
        </QueryClientProvider>,
      );

    const primeira = montar();
    await screen.findByText('1 categorias');
    primeira.unmount(); // leaves the screen
    montar(); // comes back
    await screen.findByText('1 categorias');

    expect(api.categoriasApi.categoriasControllerFindAll).toHaveBeenCalledTimes(
      1,
    );
  });

  it('an invalidation (every change goes through one) asks again at once, valid or not', async () => {
    const client = novoCliente();
    await client.fetchQuery(projetosQuery);
    await client.fetchQuery(projetosQuery);
    expect(api.projetosApi.projetosControllerFindAll).toHaveBeenCalledTimes(1);

    await client.invalidateQueries({ queryKey: ['projetos'] });
    await client.fetchQuery(projetosQuery);

    expect(api.projetosApi.projetosControllerFindAll).toHaveBeenCalledTimes(2);
  });

  it('the alerts are asked again after a movement (the items key is invalidated)', async () => {
    const client = novoCliente();
    await client.fetchQuery(notificacoesQuery);
    await client.fetchQuery(notificacoesQuery);
    expect(api.itensApi.itensControllerList).toHaveBeenCalledTimes(1);

    await client.invalidateQueries({ queryKey: ['itens'] });
    await client.fetchQuery(notificacoesQuery);

    expect(api.itensApi.itensControllerList).toHaveBeenCalledTimes(2);
  });

  it('creating a category in the select shows it without waiting for the validity to end', async () => {
    const user = userEvent.setup();
    api.categoriasApi.categoriasControllerCreate.mockResolvedValue({
      id: 2,
      nome: 'Sensores',
      ativo: true,
    });
    renderWithProviders(<CategoriaSelect value={null} onChange={vi.fn()} />);
    const campo = await screen.findByRole('combobox', { name: /^Categoria/ });
    await waitFor(() =>
      expect(
        api.categoriasApi.categoriasControllerFindAll,
      ).toHaveBeenCalledTimes(1),
    );
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'Eletrônica', ativo: true },
      { id: 2, nome: 'Sensores', ativo: true },
    ]);

    await user.type(campo, 'Sensores');
    await user.click(screen.getByRole('option', { name: /Criar “Sensores”/ }));
    await user.click(await screen.findByRole('button', { name: 'Criar' }));

    await waitFor(() =>
      expect(
        api.categoriasApi.categoriasControllerFindAll,
      ).toHaveBeenCalledTimes(2),
    );
  });
});
