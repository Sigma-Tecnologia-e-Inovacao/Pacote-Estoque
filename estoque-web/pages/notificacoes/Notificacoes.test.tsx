import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificacoesBell } from '../../components/NotificacoesBell';
import { httpError, makeItem } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Notificacoes } from './Notificacoes';

const api = vi.hoisted(() => ({
  itensApi: { itensControllerList: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const listar = api.itensApi.itensControllerList;

function Where() {
  const { pathname } = useLocation();
  return <output aria-label="local">{pathname}</output>;
}
const local = () => screen.getByLabelText('local').textContent;

const alerta = (over: Parameters<typeof makeItem>[0]) =>
  makeItem({ estoqueMinimo: 10, abaixoDoMinimo: true, ...over });

const A = alerta({
  id: 1,
  codigo: 'RES-10K',
  descricao: 'Resistor 10k',
  quantidade: 4,
  alteradoEm: new Date('2026-10-10T10:00:00Z'),
});
const B = alerta({
  id: 2,
  codigo: 'CAP-100N',
  descricao: 'Capacitor 100nF',
  quantidade: 0,
  alteradoEm: new Date('2026-10-12T10:00:00Z'),
});
const C = alerta({
  id: 3,
  codigo: 'PNE-032',
  descricao: 'Cilindro',
  quantidade: 2,
  alteradoEm: new Date('2026-10-14T10:00:00Z'),
});

const resposta = (items: ReturnType<typeof makeItem>[]) => ({
  items,
  meta: {
    page: 1,
    pageSize: 100,
    totalItems: items.length,
    totalPages: 1,
  },
});

const renderPagina = (route = '/notificacoes') =>
  renderWithProviders(
    <>
      <NotificacoesBell />
      <Notificacoes />
      <Where />
    </>,
    { route },
  );

const sino = (rotulo: string) =>
  screen.findByRole('button', { name: `Notificações: ${rotulo}` });

const tabela = () =>
  screen.findByRole('table', { name: 'Notificações do estoque' });

/** The rows of the table once it has finished loading (no spinner row). */
const linhasDe = async () => {
  const t = await tabela();
  await waitFor(() => expect(within(t).queryByRole('status')).toBeNull());
  return within(t).getAllByRole('row').slice(1);
};

describe('Notificações: contador, lista do sino e página', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    listar.mockResolvedValue(resposta([A, B, C]));
  });

  it('asks the API for the items below the minimum, all pages', async () => {
    renderPagina();
    await tabela();

    expect(listar.mock.calls[0][0]).toMatchObject({
      abaixoDoMinimo: true,
      page: 1,
      pageSize: 100,
    });
  });

  it('the counter of the bell, the popover and the page are the same number', async () => {
    const user = userEvent.setup();
    renderPagina();

    await sino('3 não lidas');
    expect(await linhasDe()).toHaveLength(3);
    expect(screen.getByText('3 notificações não lidas.')).toBeInTheDocument();

    await user.click(await sino('3 não lidas'));
    const popover = await screen.findByRole('dialog', { name: 'Notificações' });
    expect(
      within(popover).getAllByText(/^(Abaixo do mínimo|Sem estoque) · /),
    ).toHaveLength(3);
    expect(document.querySelector('.brds-count')).toHaveTextContent('3');
  });

  it('shows the same alerts in the page: date, type, item with link, description and state', async () => {
    renderPagina();

    const [primeira] = await linhasDe();
    // Newest first: PNE-032 changed last.
    expect(
      within(primeira).getByText(/^\d{2}\/\d{2}\/2026 \d{2}:\d{2}$/),
    ).toBeVisible();
    expect(within(primeira).getByText('Abaixo do mínimo')).toBeInTheDocument();
    expect(
      within(primeira).getByRole('link', { name: 'PNE-032' }),
    ).toHaveAttribute('href', '/itens/3/historico');
    expect(
      within(primeira).getByText(/Cilindro — saldo 2 UN, mínimo 10/),
    ).toBeInTheDocument();
    expect(within(primeira).getByText('Não lida')).toBeInTheDocument();
  });

  it('marks the zero-balance ones as "Sem estoque"', async () => {
    renderPagina();

    const linhas = await linhasDe();
    const cap = linhas.find(l => within(l).queryByText('CAP-100N'))!;

    expect(within(cap).getByText('Sem estoque')).toBeInTheDocument();
  });

  it('marking one as read updates the counter, the list and the page at once', async () => {
    const user = userEvent.setup();
    renderPagina();
    await sino('3 não lidas');

    await user.click(
      await screen.findByRole('button', {
        name: 'Marcar como lida: Abaixo do mínimo · PNE-032',
      }),
    );

    await sino('2 não lidas');
    expect(screen.getByText('2 notificações não lidas.')).toBeInTheDocument();
    const linhas = await linhasDe();
    expect(within(linhas[0]).getByText('Lida')).toBeInTheDocument();
    expect(
      within(linhas[0]).queryByRole('button', { name: /Marcar como lida/ }),
    ).not.toBeInTheDocument();
    // The alert is still listed: reading it does not remove it.
    expect(linhas).toHaveLength(3);
  });

  it('"Marcar todas como lidas" clears the counter and the badge disappears', async () => {
    const user = userEvent.setup();
    renderPagina();
    await sino('3 não lidas');

    await user.click(
      within(
        screen.getByRole('heading', { name: 'Notificações' }).closest('div')!
          .parentElement!,
      ).getByRole('button', { name: 'Marcar todas como lidas' }),
    );

    await sino('nenhuma não lida');
    expect(
      screen.getByText('Nenhuma notificação não lida.'),
    ).toBeInTheDocument();
    expect(document.querySelector('.brds-count')).toBeNull();
    for (const linha of await linhasDe()) {
      expect(within(linha).getByText('Lida')).toBeInTheDocument();
    }
  });

  it('there is no badge when nothing is unread, and the bell says so', async () => {
    listar.mockResolvedValue(resposta([]));
    renderPagina();

    await sino('nenhuma não lida');
    expect(document.querySelector('.brds-count')).toBeNull();
  });

  it('the read state is remembered in this browser', async () => {
    const user = userEvent.setup();
    const primeira = renderPagina();
    await sino('3 não lidas');
    await user.click(
      await screen.findByRole('button', {
        name: 'Marcar como lida: Abaixo do mínimo · PNE-032',
      }),
    );
    await sino('2 não lidas');
    primeira.unmount();

    renderPagina();

    await sino('2 não lidas');
  });

  it('opening a notification in the bell marks it as read and goes to the item', async () => {
    const user = userEvent.setup();
    renderPagina();
    await user.click(await sino('3 não lidas'));
    const popover = await screen.findByRole('dialog', { name: 'Notificações' });

    await user.click(within(popover).getByText('Abaixo do mínimo · RES-10K'));

    expect(local()).toBe('/itens/1/historico');
    await sino('2 não lidas');
  });

  it('"Ver todas as notificações" in the bell opens the notifications page', async () => {
    const user = userEvent.setup();
    renderPagina('/itens');
    await user.click(await sino('3 não lidas'));

    await user.click(
      await screen.findByRole('button', { name: /Ver todas as notificações/ }),
    );

    expect(local()).toBe('/notificacoes');
  });

  it('a restocked item stops being an alert; if it falls again it comes back as UNREAD', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderPagina();
    await sino('3 não lidas');
    await user.click(
      await screen.findByRole('button', {
        name: 'Marcar como lida: Abaixo do mínimo · PNE-032',
      }),
    );
    await sino('2 não lidas');

    // PNE-032 is restocked: no longer an alert.
    listar.mockResolvedValue(resposta([A, B]));
    await queryClient.invalidateQueries({ queryKey: ['itens'] });
    await sino('2 não lidas');
    expect(await linhasDe()).toHaveLength(2);

    // ...and falls below the minimum again: a NEW alert, unread.
    listar.mockResolvedValue(resposta([A, B, C]));
    await queryClient.invalidateQueries({ queryKey: ['itens'] });
    await sino('3 não lidas');
  });

  it('a new alert makes the counter go up', async () => {
    const { queryClient } = renderPagina();
    await sino('3 não lidas');

    listar.mockResolvedValue(
      resposta([
        A,
        B,
        C,
        alerta({ id: 4, codigo: 'NEW-1', descricao: 'Novo', quantidade: 1 }),
      ]),
    );
    await queryClient.invalidateQueries({ queryKey: ['itens'] });

    await sino('4 não lidas');
    expect(await linhasDe()).toHaveLength(4);
  });

  it('reads every page when there are more alerts than one page', async () => {
    const muitos = Array.from({ length: 150 }, (_, i) =>
      alerta({ id: 100 + i, codigo: `M-${i}`, quantidade: 1 }),
    );
    listar.mockImplementation(async ({ page }) => ({
      items: page === 1 ? muitos.slice(0, 100) : muitos.slice(100),
      meta: { page, pageSize: 100, totalItems: 150, totalPages: 2 },
    }));
    renderPagina();

    await sino('150 não lidas');
    expect(listar).toHaveBeenCalledTimes(2);
  });

  describe('filtros da página', () => {
    it('filters by read and unread', async () => {
      const user = userEvent.setup();
      renderPagina();
      await sino('3 não lidas');
      await user.click(
        await screen.findByRole('button', {
          name: 'Marcar como lida: Abaixo do mínimo · PNE-032',
        }),
      );

      await user.click(screen.getByRole('radio', { name: 'Lidas' }));
      let linhas = await linhasDe();
      expect(linhas).toHaveLength(1);
      expect(within(linhas[0]).getByText('PNE-032')).toBeInTheDocument();

      await user.click(screen.getByRole('radio', { name: 'Não lidas' }));
      linhas = await linhasDe();
      expect(linhas).toHaveLength(2);
      expect(screen.queryByText('PNE-032', { selector: 'a' })).toBeNull();

      await user.click(screen.getByRole('radio', { name: 'Todas' }));
      expect(await linhasDe()).toHaveLength(3);
    });

    it('filters by type: "Sem estoque" and "Abaixo do mínimo"', async () => {
      const user = userEvent.setup();
      renderPagina();
      await tabela();

      await user.click(screen.getByRole('radio', { name: 'Sem estoque' }));
      let linhas = await linhasDe();
      expect(linhas).toHaveLength(1);
      expect(within(linhas[0]).getByText('CAP-100N')).toBeInTheDocument();

      await user.click(screen.getByRole('radio', { name: 'Abaixo do mínimo' }));
      linhas = await linhasDe();
      expect(linhas).toHaveLength(2);
    });

    it('shows a clear empty state for the filters, with a way to clear them', async () => {
      const user = userEvent.setup();
      listar.mockResolvedValue(resposta([A, C]));
      renderPagina();
      await tabela();

      await user.click(screen.getByRole('radio', { name: 'Sem estoque' }));

      expect(
        await screen.findByText('Nenhuma notificação com esses filtros'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
      expect(await linhasDe()).toHaveLength(2);
    });

    it('shows a clear empty state when there is no alert at all', async () => {
      listar.mockResolvedValue(resposta([]));
      renderPagina();

      expect(
        await screen.findByText('Nenhuma notificação'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          'Nenhum item está abaixo do estoque mínimo no momento.',
        ),
      ).toBeInTheDocument();
    });
  });

  describe('lista longa', () => {
    it('shows 20 at first and loads more on demand', async () => {
      const user = userEvent.setup();
      const muitos = Array.from({ length: 45 }, (_, i) =>
        alerta({
          id: 100 + i,
          codigo: `M-${String(i).padStart(2, '0')}`,
          quantidade: 1,
          alteradoEm: new Date(2026, 9, 1, 0, i),
        }),
      );
      listar.mockResolvedValue(resposta(muitos));
      renderPagina();

      expect(await linhasDe()).toHaveLength(20);
      await user.click(
        screen.getByRole('button', { name: 'Mostrar mais (25 restantes)' }),
      );
      expect(await linhasDe()).toHaveLength(40);
      await user.click(
        screen.getByRole('button', { name: 'Mostrar mais (5 restantes)' }),
      );
      expect(await linhasDe()).toHaveLength(45);
      expect(
        screen.queryByRole('button', { name: /Mostrar mais/ }),
      ).not.toBeInTheDocument();
    });
  });

  describe('ordenação por coluna (no cliente)', () => {
    const itensNaOrdem = async () =>
      (await linhasDe()).map(
        l => within(l).getByRole('link').textContent as string,
      );

    it('starts newest first; clicking a header cycles ascending, descending and none, with aria-sort', async () => {
      const user = userEvent.setup();
      renderPagina();
      expect(await itensNaOrdem()).toEqual(['PNE-032', 'CAP-100N', 'RES-10K']);
      const cabecalho = () =>
        screen.getByRole('columnheader', { name: 'Item' });
      expect(cabecalho()).toHaveAttribute('aria-sort', 'none');

      await user.click(within(cabecalho()).getByRole('button'));
      expect(cabecalho()).toHaveAttribute('aria-sort', 'ascending');
      expect(await itensNaOrdem()).toEqual(['CAP-100N', 'PNE-032', 'RES-10K']);

      await user.click(within(cabecalho()).getByRole('button'));
      expect(cabecalho()).toHaveAttribute('aria-sort', 'descending');
      expect(await itensNaOrdem()).toEqual(['RES-10K', 'PNE-032', 'CAP-100N']);

      await user.click(within(cabecalho()).getByRole('button'));
      expect(cabecalho()).toHaveAttribute('aria-sort', 'none');
      expect(await itensNaOrdem()).toEqual(['PNE-032', 'CAP-100N', 'RES-10K']);
    });

    it('sorts the date by its value, not as text', async () => {
      const user = userEvent.setup();
      listar.mockResolvedValue(
        resposta([
          alerta({
            id: 5,
            codigo: 'X',
            quantidade: 1,
            alteradoEm: new Date('2026-12-01T10:00:00Z'),
          }),
          alerta({
            id: 6,
            codigo: 'Y',
            quantidade: 1,
            alteradoEm: new Date('2026-02-20T10:00:00Z'),
          }),
        ]),
      );
      renderPagina();
      await tabela();

      await user.click(
        within(screen.getByRole('columnheader', { name: 'Data' })).getByRole(
          'button',
        ),
      );

      // 20/02/2026 comes before 01/12/2026 although "01/12" < "20/02" as text.
      expect(await itensNaOrdem()).toEqual(['Y', 'X']);
    });
  });

  it('says so and offers to retry when the alerts cannot be loaded', async () => {
    listar.mockRejectedValue(
      httpError(500, { message: 'Internal server error' }),
    );
    renderPagina();

    expect(
      await screen.findAllByRole('button', { name: 'Tentar novamente' }),
    ).not.toHaveLength(0);
  });
});
