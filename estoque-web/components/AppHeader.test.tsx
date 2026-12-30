import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../api/generated';
import { httpError, makeItem, makeLogado } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { AppHeader } from './AppHeader';

const api = vi.hoisted(() => ({
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  itensApi: { itensControllerList: vi.fn() },
  authApi: { authControllerLogout: vi.fn() },
}));
vi.mock('../api/client', () => api);

/** Shows where the router is, so the tests can assert the navigation. */
function Where() {
  const { pathname, search, hash } = useLocation();
  return <output aria-label="local">{`${pathname}${search}${hash}`}</output>;
}

const renderHeader = (
  route = '/itens',
  opcoes: { usuario?: ReturnType<typeof makeLogado> | null } = {},
) =>
  renderWithProviders(
    <>
      <AppHeader />
      <Where />
    </>,
    { route, ...opcoes },
  );

const local = () => screen.getByLabelText('local').textContent;

describe('AppHeader', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'Eletrônica', ativo: true },
      { id: 2, nome: 'Peças', ativo: true },
    ]);
    window.localStorage.clear();
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 0 },
    });
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([
      {
        id: 1,
        codigo: 'INOV067',
        nome: 'Automação da linha 2',
        responsavel: null,
        ativo: true,
      },
    ]);
  });

  it('shows the company logo (the original file) and the app name', () => {
    renderHeader();

    const logo = screen.getByAltText('Calçados Beira Rio');
    expect(logo.getAttribute('src')).toMatch(/logo/);
    expect(screen.getByText('Estoque do Laboratório')).toBeInTheDocument();
  });

  it('is a sticky side menu, so it stays on screen without covering the page content', () => {
    const { container } = renderHeader();

    // Layout lives in CSS (position: sticky); here we only guard the hook it hangs on.
    expect(container.querySelector('header.app-header')).toBeInTheDocument();
  });

  it('has the menu buttons and marks the current place', () => {
    renderHeader('/saida');

    const nav = screen.getByRole('navigation', { name: 'Principal' });
    ['Dashboard', 'Itens', 'Entrada', 'Saída'].forEach(nome =>
      expect(nav).toHaveTextContent(nome),
    );
    expect(screen.getByRole('button', { name: 'Saída' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: 'Itens' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('has no link to the catálogo web', () => {
    renderHeader('/itens');
    expect(screen.queryByRole('link', { name: 'Catálogo web' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ajuda' })).toBeInTheDocument();
  });

  it('the menu buttons navigate; "Dashboard" opens the dashboard', async () => {
    const user = userEvent.setup();
    renderHeader('/itens');

    await user.click(screen.getByRole('button', { name: 'Entrada' }));
    expect(local()).toBe('/entrada');

    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    expect(local()).toBe('/dashboard');
    expect(screen.getByRole('button', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('has a "Gerenciamento" button that opens the management screen and stays marked inside it', async () => {
    const user = userEvent.setup();
    renderHeader('/itens');

    await user.click(screen.getByRole('button', { name: 'Gerenciamento' }));

    expect(local()).toBe('/gerenciamento');
    expect(
      screen.getByRole('button', { name: 'Gerenciamento' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Itens' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  describe('Ajuda (manual do usuário)', () => {
    it('is a link at the foot of the sidebar to the manual screen of the app', () => {
      renderHeader();

      const link = screen.getByRole('link', { name: 'Ajuda' });

      expect(link).toHaveAttribute('href', '/ajuda');
      expect(link).not.toHaveAttribute('target');
    });

    it('is shown to every profile and goes to /ajuda in this tab', async () => {
      const user = userEvent.setup();
      renderHeader('/itens', {
        usuario: makeLogado({ perfil: Perfil.Visualizador }),
      });

      expect(screen.getByRole('link', { name: 'Ajuda' })).toBeInTheDocument();
      await user.click(screen.getByRole('link', { name: 'Ajuda' }));

      expect(local()).toBe('/ajuda');
    });

    it('no longer has the "Ir para categoria ou projeto" search field', () => {
      renderHeader();

      expect(
        screen.queryByRole('combobox', {
          name: /Ir para categoria ou projeto/,
        }),
      ).not.toBeInTheDocument();
    });
  });

  describe('top bar and sidebar', () => {
    it('the hamburger closes and opens the sidebar (drawer)', async () => {
      const user = userEvent.setup();
      const { container } = renderHeader();
      const menu = screen.getByRole('button', { name: 'Fechar menu' });
      expect(menu).toHaveAttribute('aria-expanded', 'true');
      expect(container.querySelector('.app-side')).toHaveClass(
        'app-side--open',
      );

      await user.click(menu);

      expect(
        screen.getByRole('button', { name: 'Abrir menu' }),
      ).toHaveAttribute('aria-expanded', 'false');
      expect(container.querySelector('.app-side')).not.toHaveClass(
        'app-side--open',
      );
    });

    it('keeps every menu item, in the original order, with the same destinations', async () => {
      const user = userEvent.setup();
      renderHeader('/itens');
      const nav = screen.getByRole('navigation', { name: 'Principal' });
      const nomes = Array.from(nav.querySelectorAll('button')).map(
        b => b.textContent,
      );
      // The administrator sees Administrativo and Log too, after Gerenciamento.
      expect(nomes).toEqual([
        'Dashboard',
        'Itens',
        'Entrada',
        'Saída',
        'Ler QR',
        'Gerenciamento',
        'Administrativo',
        'Log',
        'Notificações',
      ]);

      await user.click(screen.getByRole('button', { name: 'Gerenciamento' }));
      expect(local()).toBe('/gerenciamento');
      await user.click(screen.getByRole('button', { name: 'Administrativo' }));
      expect(local()).toBe('/administrativo');
      await user.click(screen.getByRole('button', { name: 'Log' }));
      expect(local()).toBe('/log');
    });

    it('shows the signed-in usuário with initials and profile', () => {
      renderHeader();

      expect(screen.getByText('Ana Souza')).toBeInTheDocument();
      expect(screen.getByText('AS')).toBeInTheDocument();
      expect(screen.getByText('Admin')).toBeInTheDocument();
    });

    it('"Sair" ends the session on the server, forgets the usuário and goes to the login', async () => {
      const user = userEvent.setup();
      api.authApi.authControllerLogout.mockResolvedValue(undefined);
      const { queryClient } = renderHeader();

      await user.click(
        screen.getByRole('button', { name: 'Menu do usuário Ana Souza' }),
      );
      await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));

      await waitFor(() => expect(local()).toBe('/login'));
      expect(api.authApi.authControllerLogout).toHaveBeenCalledTimes(1);
      expect(queryClient.getQueryData(['auth', 'me'])).toBeNull();
    });

    it('even when the server cannot be reached, "Sair" leaves this browser signed out', async () => {
      const user = userEvent.setup();
      api.authApi.authControllerLogout.mockRejectedValue(
        httpError(500, { message: 'x' }),
      );
      renderHeader();

      await user.click(
        screen.getByRole('button', { name: 'Menu do usuário Ana Souza' }),
      );
      await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));

      await waitFor(() => expect(local()).toBe('/login'));
    });

    it('an Editor does not get the "Administrativo" nor the "Log" item; a Visualizador gets only the read-only items', () => {
      const { unmount } = renderHeader('/itens', {
        usuario: makeLogado({ perfil: Perfil.Editor }),
      });
      const nomes = () =>
        Array.from(
          screen
            .getByRole('navigation', { name: 'Principal' })
            .querySelectorAll('button'),
        ).map(b => b.textContent);
      expect(nomes()).toEqual([
        'Dashboard',
        'Itens',
        'Entrada',
        'Saída',
        'Ler QR',
        'Gerenciamento',
        'Notificações',
      ]);
      unmount();

      renderHeader('/itens', {
        usuario: makeLogado({ perfil: Perfil.Visualizador }),
      });
      expect(nomes()).toEqual([
        'Dashboard',
        'Itens',
        'Gerenciamento',
        'Notificações',
      ]);
    });
  });

  describe('notifications (items below the minimum)', () => {
    const ITEM = makeItem({
      id: 1,
      codigo: 'RES-10K',
      descricao: 'Resistor 10k',
      quantidade: 1,
      unidade: 'UN',
      estoqueMinimo: 5,
      abaixoDoMinimo: true,
    });
    const bell = (n: number) =>
      screen.findByRole('button', {
        name:
          n === 0
            ? 'Notificações: nenhuma não lida'
            : `Notificações: ${n} ${n === 1 ? 'não lida' : 'não lidas'}`,
      });

    beforeEach(() => {
      api.itensApi.itensControllerList.mockResolvedValue({
        items: [ITEM],
        meta: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
      });
    });

    it('counts the unread alerts and lists them in a popover anchored to the bell', async () => {
      const user = userEvent.setup();
      renderHeader();

      await user.click(await bell(1));

      const dialogo = await screen.findByRole('dialog', {
        name: 'Notificações',
      });
      expect(dialogo).toHaveTextContent('Abaixo do mínimo · RES-10K');
      expect(dialogo).toHaveTextContent('Marcar todas como lidas');
      expect(dialogo).toHaveTextContent('Ver todas as notificações');
    });

    describe('posição do painel', () => {
      const LARGURA = 384;
      const larguraAntes = Object.getOwnPropertyDescriptor(
        HTMLElement.prototype,
        'offsetWidth',
      );
      const rectoAntes = HTMLElement.prototype.getBoundingClientRect;

      const simular = (direita: number) => {
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
          configurable: true,
          get: () => LARGURA,
        });
        HTMLElement.prototype.getBoundingClientRect = function recto() {
          const ehSino = this.getAttribute('aria-haspopup') === 'dialog';
          return {
            top: 10,
            bottom: 54,
            height: 44,
            left: ehSino ? direita - 44 : 0,
            right: ehSino ? direita : 0,
            width: ehSino ? 44 : 0,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          } as DOMRect;
        };
      };

      afterEach(() => {
        if (larguraAntes) {
          Object.defineProperty(
            HTMLElement.prototype,
            'offsetWidth',
            larguraAntes,
          );
        }
        HTMLElement.prototype.getBoundingClientRect = rectoAntes;
      });

      it('opens to the left of the bell: its right edge on the bell, same width', async () => {
        const user = userEvent.setup();
        window.innerWidth = 1280;
        simular(1200);
        renderHeader();

        await user.click(await bell(1));

        const dialogo = await screen.findByRole('dialog', {
          name: 'Notificações',
        });
        // left + width = the right edge of the bell.
        expect(dialogo.style.left).toBe(`${1200 - LARGURA}px`);
      });

      it('never leaves the screen, even with the bell near the left edge', async () => {
        const user = userEvent.setup();
        window.innerWidth = 1280;
        simular(200);
        renderHeader();

        await user.click(await bell(1));

        const dialogo = await screen.findByRole('dialog', {
          name: 'Notificações',
        });
        expect(Number.parseFloat(dialogo.style.left)).toBeGreaterThanOrEqual(8);
      });
    });

    it('"Marcar todas" clears the counter', async () => {
      const user = userEvent.setup();
      renderHeader();
      await user.click(await bell(1));

      await user.click(
        await screen.findByRole('button', { name: 'Marcar todas como lidas' }),
      );

      expect(await bell(0)).toBeInTheDocument();
    });

    it('opens the item when its notification is clicked', async () => {
      const user = userEvent.setup();
      renderHeader();
      await user.click(await bell(1));

      await user.click(await screen.findByText('Abaixo do mínimo · RES-10K'));

      expect(local()).toBe('/itens/1/historico');
    });

    it('"Ver todas" opens the notifications page', async () => {
      const user = userEvent.setup();
      renderHeader();
      await user.click(await bell(1));

      await user.click(
        await screen.findByRole('button', {
          name: /Ver todas as notificações/,
        }),
      );

      expect(local()).toBe('/notificacoes');
    });

    it('says so and offers to retry when the alerts cannot be loaded', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerList.mockRejectedValue(
        httpError(500, { message: 'Internal server error' }),
      );
      renderHeader();

      await user.click(await bell(0));

      expect(
        await screen.findByText('Erro ao carregar notificações.'),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Tentar de novo' }),
      ).toBeInTheDocument();
    });
  });
});
