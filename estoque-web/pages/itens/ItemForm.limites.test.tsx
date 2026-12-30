import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemForm } from './ItemForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerCreate: vi.fn(),
    itensControllerUpdate: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  unidadesApi: { unidadesControllerFindAll: vi.fn() },
  fabricantesApi: { fabricantesControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const vazio = { itens: 0, movimentacoes: 0 };

const renderForm = () =>
  renderWithProviders(
    <Routes>
      <Route path="/itens/novo" element={<ItemForm />} />
    </Routes>,
    { route: '/itens/novo' },
  );

/** Sets the value directly (what paste or automation does), skipping the field's maxLength. */
const preencher = (rotulo: RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

const escolherCategoriaEUnidade = async (
  user: ReturnType<typeof userEvent.setup>,
) => {
  await user.click(screen.getByRole('combobox', { name: /Categoria/ }));
  await user.click(await screen.findByRole('option', { name: 'Eletrônica' }));
  await user.click(screen.getByRole('combobox', { name: /Unidade/ }));
  await user.click(await screen.findByRole('option', { name: 'UN' }));
};

describe('Cadastro do item: limites de tamanho', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'Eletrônica', ativo: true, usos: vazio },
    ]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'UN', ativo: true, usos: vazio },
    ]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([]);
  });

  it('estoque mínimo fracionado: recusado em unidade inteira (UN), aceito em unidade fracionável (M)', async () => {
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'UN', ativo: true, fracionavel: false, usos: vazio },
      { id: 2, nome: 'M', ativo: true, fracionavel: true, usos: vazio },
    ]);
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole('combobox', { name: /Unidade/ }));
    await user.click(await screen.findByRole('option', { name: 'UN' }));
    preencher(/^Estoque mínimo/, '2,5');
    await user.click(screen.getByRole('button', { name: 'Salvar item' }));

    expect(
      await screen.findByText(/Informe um número inteiro/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: /Unidade/ }));
    await user.click(await screen.findByRole('option', { name: 'M' }));
    await user.click(screen.getByRole('button', { name: 'Salvar item' }));

    await waitFor(() =>
      expect(
        screen.queryByText(/Informe um número inteiro/),
      ).not.toBeInTheDocument(),
    );
  });

  it('código, descrição e estoque mínimo acima do limite: erro em português junto de cada campo, sem enviar', async () => {
    const user = userEvent.setup();
    renderForm();
    await escolherCategoriaEUnidade(user);
    preencher(/^Código/, 'C'.repeat(41));
    preencher(/^Descrição/, 'D'.repeat(256));
    preencher(/^Estoque mínimo/, '1000000000');

    await user.click(screen.getByRole('button', { name: 'Salvar item' }));

    expect(
      await screen.findAllByText('Use no máximo 40 caracteres.'),
    ).not.toHaveLength(0);
    expect(
      screen.getByText('Use no máximo 255 caracteres.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Informe um número de até 999.999.999.'),
    ).toBeInTheDocument();
    expect(api.itensApi.itensControllerCreate).not.toHaveBeenCalled();
  });

  it('se o servidor ainda devolver a mensagem em inglês, ela vira erro do campo, em português', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerCreate.mockRejectedValue(
      httpError(400, {
        statusCode: 400,
        message: [
          'codigo must be shorter than or equal to 40 characters',
          'estoqueMinimo must not be greater than 999999999',
        ],
      }),
    );
    renderForm();
    await escolherCategoriaEUnidade(user);
    preencher(/^Código/, 'ABC');
    preencher(/^Descrição/, 'Item');

    await user.click(screen.getByRole('button', { name: 'Salvar item' }));

    expect(
      await screen.findByText('Use no máximo 40 caracteres.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Informe um valor de até 999.999.999.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/must be shorter/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível salvar o item/)).toBeNull();
  });
});
