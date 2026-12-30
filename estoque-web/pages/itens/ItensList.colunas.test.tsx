import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeResumo } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItensList } from './ItensList';

const api = vi.hoisted(() => ({
  itensApi: { itensControllerList: vi.fn() },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  movimentacoesApi: { movimentacoesControllerResumo: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const cabecalho = (nome: string) =>
  screen.queryByRole('columnheader', { name: new RegExp(`^${nome}`) });

/** F-02: "Limpar" never leaves the list without the columns that identify the items. */
describe('Lista de itens: Limpar e Exibir todas nas colunas (F-02)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.movimentacoesApi.movimentacoesControllerResumo.mockResolvedValue(
      makeResumo(),
    );
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [
        makeItem({ id: 1, codigo: 'RES-10K', descricao: 'Resistor 10k' }),
      ],
      meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
    });
  });

  const abrir = async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/itens" element={<ItensList />} />
      </Routes>,
      { route: '/itens' },
    );
    await screen.findByText('RES-10K');
    await user.click(screen.getByRole('button', { name: /^Colunas/ }));
    const dialogo = await screen.findByRole('dialog', {
      name: 'Escolher as colunas visíveis',
    });
    return { user, dialogo };
  };

  it('Código e Descrição não são opções: ficam sempre na lista', async () => {
    const { dialogo } = await abrir();

    const nomes = within(dialogo)
      .getAllByRole('checkbox')
      .map((c) => c.closest('label')?.textContent);
    expect(nomes).not.toContain('Código');
    expect(nomes).not.toContain('Descrição');
  });

  it('com todas marcadas o botão é "Limpar"; ele esconde as opcionais e mantém Código, Descrição e Status', async () => {
    const { user, dialogo } = await abrir();

    await user.click(within(dialogo).getByRole('button', { name: 'Limpar' }));

    expect(cabecalho('Código')).toBeInTheDocument();
    expect(cabecalho('Descrição')).toBeInTheDocument();
    expect(cabecalho('Status')).toBeInTheDocument();
    expect(cabecalho('Categoria')).not.toBeInTheDocument();
    expect(cabecalho('Saldo')).not.toBeInTheDocument();
    expect(screen.getByText('RES-10K')).toBeVisible();
  });

  it('faltando uma coluna, o botão passa a "Exibir todas" e volta a mostrar tudo', async () => {
    const { user, dialogo } = await abrir();
    await user.click(
      within(dialogo).getByRole('checkbox', { name: 'Categoria' }),
    );

    expect(
      within(dialogo).queryByRole('button', { name: 'Limpar' }),
    ).not.toBeInTheDocument();
    await user.click(
      within(dialogo).getByRole('button', { name: 'Exibir todas' }),
    );

    expect(cabecalho('Categoria')).toBeInTheDocument();
    expect(cabecalho('Saldo')).toBeInTheDocument();
    within(dialogo)
      .getAllByRole('checkbox')
      .forEach((c) => expect(c).toBeChecked());
    expect(
      within(dialogo).getByRole('button', { name: 'Limpar' }),
    ).toBeInTheDocument();
  });

  it('depois de Limpar dá para voltar com "Exibir todas"', async () => {
    const { user, dialogo } = await abrir();

    await user.click(within(dialogo).getByRole('button', { name: 'Limpar' }));
    await user.click(
      within(dialogo).getByRole('button', { name: 'Exibir todas' }),
    );

    expect(cabecalho('Imagem')).toBeInTheDocument();
    expect(cabecalho('Valor total')).toBeInTheDocument();
  });

  it('quem já tinha ficado sem colunas (estado salvo no navegador) volta a ver Código e Descrição', async () => {
    window.localStorage.setItem(
      'estoque.colunas.itens',
      JSON.stringify([
        'imagem',
        'codigo',
        'descricao',
        'categoria',
        'localizacao',
        'quantidade',
        'estoqueMinimo',
        'valorUnitario',
        'valorTotal',
      ]),
    );

    const { user, dialogo } = await abrir();

    expect(cabecalho('Código')).toBeInTheDocument();
    expect(cabecalho('Descrição')).toBeInTheDocument();
    expect(cabecalho('Categoria')).not.toBeInTheDocument();
    await user.click(
      within(dialogo).getByRole('button', { name: 'Exibir todas' }),
    );
    expect(cabecalho('Categoria')).toBeInTheDocument();
  });
});
