import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test/render';
import { AppShell } from './AppShell';

// The real header needs the API; here it only has to be "a lot of things before the content".
vi.mock('./AppHeader', () => ({
  AppHeader: () => (
    <nav aria-label="Menu principal">
      <a href="/itens">Itens</a>
      <a href="/entrada">Entrada</a>
    </nav>
  ),
}));

const renderShell = () =>
  renderWithProviders(
    <Routes>
      <Route element={<AppShell />}>
        <Route
          path="/itens"
          element={
            <main>
              <button type="button">Primeiro botão da página</button>
            </main>
          }
        />
      </Route>
    </Routes>,
    { route: '/itens' },
  );

describe('AppShell: link "Pular para o conteúdo"', () => {
  it('é o primeiro item a receber o foco, antes do menu', async () => {
    const user = userEvent.setup();
    renderShell();

    await user.tab();

    expect(
      screen.getByRole('link', { name: 'Pular para o conteúdo' }),
    ).toHaveFocus();
  });

  it('leva o foco ao conteúdo principal, sem passar pelos itens do menu', async () => {
    const user = userEvent.setup();
    renderShell();
    await user.tab();

    await user.keyboard('{Enter}');
    expect(document.getElementById('conteudo-principal')).toHaveFocus();

    // The next Tab goes to the first control of the page, not back to the menu.
    await user.tab();
    expect(
      screen.getByRole('button', { name: 'Primeiro botão da página' }),
    ).toHaveFocus();
  });
});
