import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItensList } from './ItensList';

const api = vi.hoisted(() => ({
  itensApi: { itensControllerList: vi.fn(), itensControllerFindById: vi.fn() },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  movimentacoesApi: { movimentacoesControllerResumo: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const caixa = (codigo: string) => ({
  name: `Marcar ${codigo} para imprimir etiqueta`,
});

describe('Lista de itens: etiquetas QR', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  });

  beforeEach(() => {
    vi.resetAllMocks();
    window.print = vi.fn();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    const itens = [
      makeItem({ id: 1, codigo: 'RES-1', descricao: 'Resistor um' }),
      makeItem({ id: 2, codigo: 'CAP-2', descricao: 'Capacitor dois' }),
    ];
    api.itensApi.itensControllerList.mockResolvedValue({
      items: itens,
      meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
    });
    api.itensApi.itensControllerFindById.mockImplementation(
      ({ id }: { id: number }) =>
        Promise.resolve(itens.find((i) => i.id === id)),
    );
    renderWithProviders(
      <Routes>
        <Route path="/itens" element={<ItensList />} />
      </Routes>,
      { route: '/itens' },
    );
  });

  it('a Seleção e os botões de etiqueta ficam à esquerda de Colunas', async () => {
    const user = userEvent.setup();
    await screen.findByText('Resistor um');
    await user.click(screen.getByRole('switch', { name: 'Seleção' }));
    await user.click(screen.getByRole('checkbox', caixa('RES-1')));

    const colunas = screen.getByRole('button', { name: /^Colunas/ });
    for (const antes of [
      screen.getByRole('switch', { name: 'Seleção' }),
      screen.getByRole('button', { name: 'Imprimir etiquetas (1)' }),
      screen.getByRole('button', { name: 'Limpar marcação' }),
    ]) {
      expect(
        antes.compareDocumentPosition(colunas) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('as caixas de marcar só aparecem com a Seleção ligada', async () => {
    const user = userEvent.setup();
    await screen.findByText('Resistor um');
    expect(screen.queryByRole('checkbox', caixa('RES-1'))).not.toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Seleção' }));

    expect(screen.getByRole('checkbox', caixa('RES-1'))).toBeInTheDocument();
    expect(screen.getByRole('checkbox', caixa('CAP-2'))).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Seleção' }));
    expect(screen.queryByRole('checkbox', caixa('RES-1'))).not.toBeInTheDocument();
  });

  it('marca itens e imprime as etiquetas só dos marcados, numa janela (a marca não abre o menu da linha)', async () => {
    const user = userEvent.setup();
    await screen.findByText('Resistor um');
    await user.click(screen.getByRole('switch', { name: 'Seleção' }));
    expect(
      screen.queryByRole('button', { name: /Imprimir etiquetas/ }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', caixa('RES-1')));
    await user.click(screen.getByRole('checkbox', caixa('CAP-2')));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Imprimir etiquetas (2)' }),
    );

    expect(await screen.findByRole('img', { name: 'QR ITM:1' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR ITM:2' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Etiquetas de itens' })).toBeInTheDocument();
  });

  it('Limpar marcação desmarca tudo', async () => {
    const user = userEvent.setup();
    await screen.findByText('Resistor um');
    await user.click(screen.getByRole('switch', { name: 'Seleção' }));
    const marca = screen.getByRole('checkbox', caixa('RES-1'));
    await user.click(marca);

    await user.click(screen.getByRole('button', { name: 'Limpar marcação' }));

    expect(marca).not.toBeChecked();
    expect(
      screen.queryByRole('button', { name: /Imprimir etiquetas/ }),
    ).not.toBeInTheDocument();
  });

  it('desligar a Seleção descarta o que estava marcado', async () => {
    const user = userEvent.setup();
    await screen.findByText('Resistor um');
    await user.click(screen.getByRole('switch', { name: 'Seleção' }));
    await user.click(screen.getByRole('checkbox', caixa('RES-1')));

    await user.click(screen.getByRole('switch', { name: 'Seleção' }));

    expect(
      screen.queryByRole('button', { name: /Imprimir etiquetas/ }),
    ).not.toBeInTheDocument();
  });

  it('o menu do item tem Etiqueta, que abre a janela só com aquele item', async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByText('Capacitor dois'));

    await user.click(await screen.findByRole('menuitem', { name: /Etiqueta/ }));

    expect(await screen.findByRole('img', { name: 'QR ITM:2' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'QR ITM:1' })).not.toBeInTheDocument();
  });
});
