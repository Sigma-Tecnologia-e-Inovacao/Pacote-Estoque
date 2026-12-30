import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../api/generated';
import { httpError, makeLogado } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { MenuAvatar } from './MenuAvatar';

const api = vi.hoisted(() => ({
  authApi: { authControllerLogout: vi.fn() },
}));
vi.mock('../api/client', () => api);

function Where() {
  const { pathname } = useLocation();
  return <output aria-label="local">{pathname}</output>;
}
const local = () => screen.getByLabelText('local').textContent;

const renderMenu = (usuario = makeLogado()) =>
  renderWithProviders(
    <>
      <MenuAvatar />
      <Where />
    </>,
    { route: '/itens', usuario },
  );

const gatilho = () =>
  screen.getByRole('button', { name: 'Menu do usuário Ana Souza' });

describe('MenuAvatar', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.authApi.authControllerLogout.mockResolvedValue(undefined);
  });

  it('shows the avatar with the initials, the name and the profile', () => {
    renderMenu();

    expect(screen.getByText('AS')).toBeInTheDocument();
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(gatilho()).toHaveAttribute('aria-haspopup', 'menu');
    expect(gatilho()).toHaveAttribute('aria-expanded', 'false');
  });

  it('clicking it opens a menu with name, profile and e-mail, and the three options', async () => {
    const user = userEvent.setup();
    renderMenu(makeLogado({ perfil: Perfil.Editor }));

    await user.click(gatilho());

    const dialogo = await screen.findByRole('dialog', {
      name: 'Menu do usuário',
    });
    expect(within(dialogo).getByText('Ana Souza')).toBeInTheDocument();
    expect(within(dialogo).getByText('Editor')).toBeInTheDocument();
    expect(within(dialogo).getByText('ana@empresa.com.br')).toBeInTheDocument();
    expect(
      within(dialogo)
        .getAllByRole('menuitem')
        .map(o => o.textContent),
    ).toEqual(['Perfil', 'Alterar senha', 'Sair']);
    expect(gatilho()).toHaveAttribute('aria-expanded', 'true');
  });

  it('"Perfil" opens the profile screen', async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(gatilho());

    await user.click(await screen.findByRole('menuitem', { name: 'Perfil' }));

    expect(local()).toBe('/perfil');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('"Alterar senha" opens the password screen', async () => {
    const user = userEvent.setup();
    renderMenu();
    await user.click(gatilho());

    await user.click(
      await screen.findByRole('menuitem', { name: 'Alterar senha' }),
    );

    expect(local()).toBe('/perfil/senha');
  });

  it('"Sair" ends the session on the server, forgets the user and goes to the login', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderMenu();
    await user.click(gatilho());

    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));

    await waitFor(() => expect(local()).toBe('/login'));
    expect(api.authApi.authControllerLogout).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(['auth', 'me'])).toBeNull();
  });

  it('"Sair" leaves this browser signed out even if the server cannot be reached', async () => {
    const user = userEvent.setup();
    api.authApi.authControllerLogout.mockRejectedValue(
      httpError(500, { message: 'x' }),
    );
    renderMenu();
    await user.click(gatilho());

    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));

    await waitFor(() => expect(local()).toBe('/login'));
  });

  it('closes on Esc and on a click outside', async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.click(gatilho());
    await screen.findByRole('menu');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(gatilho());
    await screen.findByRole('menu');
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('works with the keyboard: Enter opens it, the arrows move, Enter chooses', async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.tab();
    expect(gatilho()).toHaveFocus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Perfil' })).toHaveFocus(),
    );
    await user.keyboard('{ArrowDown}{Enter}');

    expect(local()).toBe('/perfil/senha');
  });

  it('no longer has a loose "Sair" button in the bar: it is inside the menu', () => {
    renderMenu();

    expect(
      screen.queryByRole('button', { name: 'Sair' }),
    ).not.toBeInTheDocument();
  });
});
