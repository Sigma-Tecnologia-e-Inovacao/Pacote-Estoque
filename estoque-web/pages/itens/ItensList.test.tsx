import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusItem } from '../../api/generated';
import { makeItem, makeResumo } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItensList } from './ItensList';

const api = vi.hoisted(() => ({
  itensApi: { itensControllerList: vi.fn() },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  movimentacoesApi: { movimentacoesControllerResumo: vi.fn() },
}));
vi.mock('../../api/client', () => api);

function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="local">{`${pathname}${search}`}</output>;
}

const page = (items: ReturnType<typeof makeItem>[]) => ({
  items,
  meta: { page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 },
});

const renderLista = () =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/itens" element={<ItensList />} />
        <Route path="*" element={<span>outra tela</span>} />
      </Routes>
      <Where />
    </>,
    { route: '/itens' },
  );

const local = () => screen.getByLabelText('local').textContent;
const dialogo = () => screen.queryByRole('dialog');

describe('Lista de itens — mini formulário do item', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.movimentacoesApi.movimentacoesControllerResumo.mockResolvedValue(
      makeResumo(),
    );
    api.itensApi.itensControllerList.mockResolvedValue(
      page([
        makeItem({
          id: 1,
          codigo: 'RES-10K',
          quantidade: 130,
          estoqueMinimo: 200,
          abaixoDoMinimo: true,
          localizacao: 'Gaveta 3',
        }),
        makeItem({
          id: 2,
          codigo: 'CAP-100N',
          descricao: 'Capacitor 100nF',
          quantidade: 500,
        }),
        makeItem({
          id: 3,
          codigo: 'OLD-1',
          descricao: 'Item baixado',
          status: StatusItem.Baixado,
        }),
      ]),
    );
  });

  it('opens next to the clicked item with its information and the four actions (and Excluir item for an Admin)', async () => {
    const user = userEvent.setup();
    renderLista();

    await user.click(await screen.findByText('Resistor 10k 1/4W'));

    const mini = await screen.findByRole('dialog', {
      name: 'Ações do item RES-10K',
    });
    expect(within(mini).getByText('RES-10K')).toBeInTheDocument();
    expect(within(mini).getByText('Resistor 10k 1/4W')).toBeInTheDocument();
    expect(within(mini).getByText(/Saldo 130 UN/)).toBeInTheDocument();
    expect(within(mini).getByText('Abaixo do mínimo')).toBeInTheDocument();
    const menu = within(mini).getByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map(opcao => opcao.querySelector('.app-menu__label')?.textContent),
    ).toEqual(['Histórico', 'Editar', 'Entrada', 'Saída', 'Etiqueta', 'Excluir item']);
    within(menu)
      .getAllByRole('menuitem')
      .forEach(opcao => expect(opcao).not.toHaveAttribute('aria-disabled'));
    // No intermediate step: no radio choice and no "Continuar".
    expect(within(mini).queryByRole('radio')).not.toBeInTheDocument();
    expect(
      within(mini).queryByRole('button', { name: 'Continuar' }),
    ).not.toBeInTheDocument();
  });

  it('has no "Ações" column or button: the row itself opens the menu, also with Enter from the keyboard', async () => {
    const user = userEvent.setup();
    renderLista();
    await screen.findByText('CAP-100N');

    expect(
      screen.queryByRole('columnheader', { name: 'Ações' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Ações do item/ }),
    ).not.toBeInTheDocument();

    const linha = screen.getByText('CAP-100N').closest('tr') as HTMLElement;
    linha.focus();
    await user.keyboard('{Enter}');

    expect(
      await screen.findByRole('dialog', { name: 'Ações do item CAP-100N' }),
    ).toBeInTheDocument();
  });

  it('closes on Esc', async () => {
    const user = userEvent.setup();
    renderLista();
    await user.click(await screen.findByText('Resistor 10k 1/4W'));
    await screen.findByRole('dialog');

    await user.keyboard('{Escape}');

    expect(dialogo()).not.toBeInTheDocument();
  });

  it('closes on a click outside', async () => {
    const user = userEvent.setup();
    renderLista();
    await user.click(await screen.findByText('Resistor 10k 1/4W'));
    await screen.findByRole('dialog');

    await user.click(document.body);

    expect(dialogo()).not.toBeInTheDocument();
  });

  it('clicking the same item again closes it; another item moves it', async () => {
    const user = userEvent.setup();
    renderLista();
    await user.click(await screen.findByText('Resistor 10k 1/4W'));
    await screen.findByRole('dialog', { name: 'Ações do item RES-10K' });

    await user.click(
      within(screen.getByRole('table')).getByText('Capacitor 100nF'),
    );
    expect(
      await screen.findByRole('dialog', { name: 'Ações do item CAP-100N' }),
    ).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('table')).getByText('Capacitor 100nF'),
    );
    expect(dialogo()).not.toBeInTheDocument();
  });

  it('one click on an action leads straight to its screen and the menu closes', async () => {
    const casos: Array<[RegExp, string]> = [
      [/^Histórico/, '/itens/1/historico'],
      [/^Editar/, '/itens/1/editar'],
      [/^Entrada/, '/entrada?itemId=1'],
      [/^Saída/, '/saida?itemId=1'],
    ];
    for (const [acao, destino] of casos) {
      const user = userEvent.setup();
      const { unmount } = renderLista();
      await user.click(await screen.findByText('Resistor 10k 1/4W'));

      await user.click(await screen.findByRole('menuitem', { name: acao }));

      expect(local()).toBe(destino);
      expect(dialogo()).not.toBeInTheDocument();
      unmount();
    }
  });

  it('works with the keyboard: arrows move, Enter chooses, Esc closes without going anywhere', async () => {
    const user = userEvent.setup();
    renderLista();
    await user.click(await screen.findByText('Resistor 10k 1/4W'));
    // The focus enters the menu on the first option.
    await vi.waitFor(() =>
      expect(
        screen.getByRole('menuitem', { name: /^Histórico/ }),
      ).toHaveFocus(),
    );

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /^Editar/ })).toHaveFocus();
    await user.keyboard('{End}');
    expect(
      screen.getByRole('menuitem', { name: /^Excluir item/ }),
    ).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('menuitem', { name: /^Histórico/ })).toHaveFocus();
    await user.keyboard('{Escape}');

    expect(dialogo()).not.toBeInTheDocument();
    expect(local()).toBe('/itens');

    await user.click(await screen.findByText('Resistor 10k 1/4W'));
    await user.keyboard('{ArrowDown}{Enter}');
    expect(local()).toBe('/itens/1/editar');
  });

  it('does not offer entrada or saída for a baixado item, and says why', async () => {
    const user = userEvent.setup();
    renderLista();

    await user.click(await screen.findByText('Item baixado'));

    const mini = await screen.findByRole('dialog');
    const entrada = within(mini).getByRole('menuitem', { name: /^Entrada/ });
    const saida = within(mini).getByRole('menuitem', { name: /^Saída/ });
    expect(entrada).toHaveAttribute('aria-disabled', 'true');
    expect(saida).toHaveAttribute('aria-disabled', 'true');
    expect(entrada).toHaveAttribute(
      'title',
      'Item baixado não aceita entrada nem saída',
    );
    expect(
      within(mini).getByRole('menuitem', { name: /^Editar/ }),
    ).not.toHaveAttribute('aria-disabled');

    // A disabled option does nothing, and the keyboard skips it.
    await user.click(entrada);
    expect(local()).toBe('/itens');
    // Going up from the first option wraps to the last usable one (Excluir item).
    await user.keyboard('{Home}{ArrowUp}');
    expect(
      within(mini).getByRole('menuitem', { name: /^Excluir item/ }),
    ).toHaveFocus();
  });

  it('a click on the código link still goes to the history and does not open the form', async () => {
    const user = userEvent.setup();
    renderLista();

    await user.click(await screen.findByRole('link', { name: 'RES-10K' }));

    expect(local()).toBe('/itens/1/historico');
    expect(dialogo()).not.toBeInTheDocument();
  });

  it('no longer carries the movement report: it lives in its own page', async () => {
    renderLista();

    await screen.findByRole('heading', { name: 'Itens' });

    expect(
      screen.queryByRole('heading', { name: /Relatório/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: /Gráfico/ }),
    ).not.toBeInTheDocument();
  });

  describe('valor unitário e valor total', () => {
    const linhaDe = async (codigo: string) =>
      (await screen.findByText(codigo)).closest('tr') as HTMLElement;

    it('has the two value columns, right-aligned, between "Mínimo" and "Status"', async () => {
      renderLista();
      await screen.findByText('RES-10K');

      const cabecalhos = screen
        .getAllByRole('columnheader')
        .map(c => c.textContent);
      expect(cabecalhos.indexOf('Valor unitário')).toBe(
        cabecalhos.indexOf('Mínimo') + 1,
      );
      expect(cabecalhos.indexOf('Valor total')).toBe(
        cabecalhos.indexOf('Valor unitário') + 1,
      );
      expect(
        screen.getByRole('columnheader', { name: 'Valor unitário' }),
      ).toHaveClass('brds-dt__cell--right');
      expect(
        screen.getByRole('columnheader', { name: 'Valor total' }),
      ).toHaveClass('brds-dt__cell--right');
    });

    it('shows both amounts in reais, with two decimals', async () => {
      api.itensApi.itensControllerList.mockResolvedValue(
        page([
          makeItem({
            id: 4,
            codigo: 'VAL-1',
            quantidade: 130,
            valorUnitario: 12.5,
            valorTotal: 1625,
          }),
        ]),
      );
      renderLista();

      const linha = await linhaDe('VAL-1');

      expect(within(linha).getByText(/R\$\s12,50/)).toBeInTheDocument();
      expect(within(linha).getByText(/R\$\s1\.625,00/)).toBeInTheDocument();
    });

    it('shows a dash, never an error or an invented zero, for items without a unit price', async () => {
      renderLista();

      const linha = await linhaDe('RES-10K');

      expect(within(linha).queryByText(/R\$/)).not.toBeInTheDocument();
      const celulas = within(linha).getAllByRole('cell');
      const unitario = celulas[8];
      const total = celulas[9];
      expect(unitario).toHaveTextContent('—');
      expect(total).toHaveTextContent('—');
    });
  });
});
