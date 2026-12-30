import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render';
import { Administrativo } from './Administrativo';

const api = vi.hoisted(() => ({
  usuariosApi: { usuariosControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const renderTela = (route = '/administrativo') =>
  renderWithProviders(
    <Routes>
      <Route path="/administrativo" element={<Administrativo />} />
    </Routes>,
    { route },
  );

describe('Administrativo (admin)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.usuariosApi.usuariosControllerFindAll.mockResolvedValue([]);
  });

  it('shows the usuários, without an environment tab', async () => {
    renderTela();

    expect(
      await screen.findByRole('heading', { name: 'Administrativo' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(api.usuariosApi.usuariosControllerFindAll).toHaveBeenCalled(),
    );
    expect(screen.queryByRole('tab', { name: 'Ambiente' })).not.toBeInTheDocument();
    expect(screen.queryByText(/ambiente/i)).not.toBeInTheDocument();
  });

  it('opens the same screen from the old tab links (?aba=ambiente, ?aba=usuarios)', async () => {
    for (const rota of ['/administrativo?aba=ambiente', '/administrativo?aba=usuarios']) {
      const { unmount } = renderTela(rota);
      expect(
        await screen.findByRole('heading', { name: 'Administrativo' }),
      ).toBeInTheDocument();
      unmount();
    }
  });
});
