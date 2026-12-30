import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, makeItem } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemForm } from './ItemForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerCreate: vi.fn(),
    itensControllerUpdate: vi.fn(),
    itensControllerUploadImagem: vi.fn(),
    itensControllerUploadManual: vi.fn(),
  },
  categoriasApi: {
    categoriasControllerFindAll: vi.fn(),
    categoriasControllerCreate: vi.fn(),
  },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: {
    localizacoesControllerFindAll: vi.fn(),
    localizacoesControllerCreate: vi.fn(),
  },
  unidadesApi: {
    unidadesControllerFindAll: vi.fn(),
    unidadesControllerCreate: vi.fn(),
  },
  fabricantesApi: {
    fabricantesControllerFindAll: vi.fn(),
    fabricantesControllerCreate: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const PROJETOS = [
  {
    id: 1,
    codigo: 'PRJ-1',
    nome: 'Projeto Um',
    responsavel: null,
    ativo: true,
    usos: { itens: 0, movimentacoes: 0 },
  },
  {
    id: 2,
    codigo: 'PRJ-2',
    nome: 'Projeto Dois',
    responsavel: null,
    ativo: true,
    usos: { itens: 0, movimentacoes: 0 },
  },
];

const renderForm = (route: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/itens/novo" element={<ItemForm />} />
      <Route path="/itens/:id/editar" element={<ItemForm />} />
      <Route path="*" element={<span>lista</span>} />
    </Routes>,
    { route },
  );

const abrirProjetos = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    screen.getByRole('button', { name: /^Escolha os projetos/ }),
  );
  return screen.findByRole('dialog', { name: 'Projetos do item' });
};

describe('Cadastro do item: projetos (vários)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:previa');
    URL.revokeObjectURL = vi.fn();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'Eletrônica',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
    ]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue(PROJETOS);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'UN',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
    ]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerCreate.mockResolvedValue(makeItem({ id: 101 }));
    api.itensApi.itensControllerUpdate.mockResolvedValue(makeItem());
  });

  it('creates the item linked to the projetos chosen (several)', async () => {
    const user = userEvent.setup();
    renderForm('/itens/novo');
    await user.type(screen.getByLabelText(/^Código/), 'RES-10K');
    await user.type(screen.getByLabelText(/^Descrição/), 'Resistor');
    await user.click(screen.getByRole('combobox', { name: /^Unidade/ }));
    await user.click(await screen.findByRole('option', { name: 'UN' }));
    await user.click(screen.getByRole('combobox', { name: /^Categoria/ }));
    await user.click(await screen.findByRole('option', { name: 'Eletrônica' }));

    const popup = await abrirProjetos(user);
    await user.click(within(popup).getByRole('checkbox', { name: /PRJ-1/ }));
    await user.click(within(popup).getByRole('checkbox', { name: /PRJ-2/ }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Salvar item' }));

    await waitFor(() =>
      expect(api.itensApi.itensControllerCreate).toHaveBeenCalledTimes(1),
    );
    const { createItemDto } =
      api.itensApi.itensControllerCreate.mock.calls[0][0];
    expect(createItemDto.projetoIds).toEqual([1, 2]);
    expect(createItemDto).not.toHaveProperty('projetoId');
  });

  it('creates the item with no projeto when none is chosen', async () => {
    const user = userEvent.setup();
    renderForm('/itens/novo');
    await user.type(screen.getByLabelText(/^Código/), 'RES-10K');
    await user.type(screen.getByLabelText(/^Descrição/), 'Resistor');
    await user.click(screen.getByRole('combobox', { name: /^Unidade/ }));
    await user.click(await screen.findByRole('option', { name: 'UN' }));
    await user.click(screen.getByRole('combobox', { name: /^Categoria/ }));
    await user.click(await screen.findByRole('option', { name: 'Eletrônica' }));

    await user.click(screen.getByRole('button', { name: 'Salvar item' }));

    await waitFor(() =>
      expect(api.itensApi.itensControllerCreate).toHaveBeenCalledTimes(1),
    );
    expect(
      api.itensApi.itensControllerCreate.mock.calls[0][0].createItemDto
        .projetoIds,
    ).toEqual([]);
  });

  it('on edit comes with the projetos of the item checked and sends the complete set', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({
        id: 1,
        projetoId: 1,
        projeto: { id: 1, codigo: 'PRJ-1', nome: 'Projeto Um' },
        projetos: [{ id: 1, codigo: 'PRJ-1', nome: 'Projeto Um' }],
      }),
    );
    renderForm('/itens/1/editar');
    await screen.findByDisplayValue('RES-10K');

    const popup = await abrirProjetos(user);
    expect(
      within(popup).getByRole('checkbox', { name: /PRJ-1/ }),
    ).toBeChecked();
    expect(
      within(popup).getByRole('checkbox', { name: /PRJ-2/ }),
    ).not.toBeChecked();
    await user.click(within(popup).getByRole('checkbox', { name: /PRJ-2/ }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /^Salvar/ }));

    await waitFor(() =>
      expect(api.itensApi.itensControllerUpdate).toHaveBeenCalledTimes(1),
    );
    const { updateItemDto } =
      api.itensApi.itensControllerUpdate.mock.calls[0][0];
    expect(updateItemDto.projetoIds).toEqual([1, 2]);
    expect(updateItemDto).not.toHaveProperty('projetoId');
  });

  it('shows the refusal on the field when a projeto taken out still has quantity', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({
        id: 1,
        projetos: [{ id: 1, codigo: 'PRJ-1', nome: 'Projeto Um' }],
      }),
    );
    api.itensApi.itensControllerUpdate.mockRejectedValue(
      httpError(409, {
        error: 'QUANTIDADE_NO_PROJETO',
        message:
          'O item ainda tem 4 UN no projeto PRJ-1. Zere a quantidade com uma saída antes de desvincular.',
      }),
    );
    renderForm('/itens/1/editar');
    await screen.findByDisplayValue('RES-10K');
    const popup = await abrirProjetos(user);
    await user.click(within(popup).getByRole('checkbox', { name: /PRJ-1/ }));
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: /^Salvar/ }));

    expect(
      await screen.findByText(/ainda tem 4 UN no projeto PRJ-1/),
    ).toBeInTheDocument();
  });
});
