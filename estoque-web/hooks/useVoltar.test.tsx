import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useVoltar } from './useVoltar';

function Tela({ nome }: { nome: string }) {
  const voltar = useVoltar();
  const { pathname, search } = useLocation();
  return (
    <>
      <output aria-label="local">{`${pathname}${search}`}</output>
      <span>{nome}</span>
      <button type="button" onClick={voltar}>
        Cancelar
      </button>
    </>
  );
}

const renderTelas = (entradas: string[], indice?: number) =>
  render(
    <MemoryRouter initialEntries={entradas} initialIndex={indice}>
      <Routes>
        <Route path="/itens" element={<Tela nome="lista" />} />
        <Route path="/itens/:id/editar" element={<Tela nome="editar" />} />
        <Route path="/relatorio" element={<Tela nome="relatorio" />} />
      </Routes>
    </MemoryRouter>,
  );

const local = () => screen.getByLabelText('local').textContent;

describe('useVoltar', () => {
  it('goes back to the screen it came from, with its filters', async () => {
    const user = userEvent.setup();
    renderTelas(['/itens?projetoId=p1&page=2', '/itens/x/editar']);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(local()).toBe('/itens?projetoId=p1&page=2');
  });

  it('goes back to wherever it came from, not always to the list', async () => {
    const user = userEvent.setup();
    renderTelas(['/relatorio', '/itens/x/editar']);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(local()).toBe('/relatorio');
  });

  it('opened directly (no previous screen) goes to the item list', async () => {
    const user = userEvent.setup();
    renderTelas(['/itens/x/editar']);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(local()).toBe('/itens');
  });
});
