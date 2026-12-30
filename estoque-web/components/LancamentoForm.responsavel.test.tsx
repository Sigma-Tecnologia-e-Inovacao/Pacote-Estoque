import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Entrada } from '../pages/entrada';
import { Saida } from '../pages/saida';
import { makeItem, makeMovimentacao } from '../test/fixtures';
import { renderWithProviders } from '../test/render';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  usuariosApi: { usuariosControllerResponsaveis: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerSaida: vi.fn(),
    movimentacoesControllerEntrada: vi.fn(),
  },
}));
vi.mock('../api/client', () => api);

const saida = api.movimentacoesApi.movimentacoesControllerSaida;
const entrada = api.movimentacoesApi.movimentacoesControllerEntrada;

const renderSaida = () =>
  renderWithProviders(
    <Routes>
      <Route path="/saida" element={<Saida />} />
    </Routes>,
    { route: '/saida?itemId=1' },
  );

const renderEntrada = () =>
  renderWithProviders(
    <Routes>
      <Route path="/entrada" element={<Entrada />} />
    </Routes>,
    { route: '/entrada?itemId=1' },
  );

const campo = () => screen.getByRole('combobox', { name: 'Responsável' });
const registrarSaida = () =>
  screen.getByRole('button', { name: 'Registrar saída' });

const prepararSaida = async (user: ReturnType<typeof userEvent.setup>) => {
  renderSaida();
  await screen.findByText('RES-10K');
  await user.type(screen.getByLabelText(/^Quantidade/), '2');
};

describe('Responsável das entradas e saídas', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 120 }),
    );
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([
      { id: 1, nome: 'Ana Souza' },
      { id: 2, nome: 'Bruno Lima' },
    ]);
    saida.mockResolvedValue(makeMovimentacao());
    entrada.mockResolvedValue(makeMovimentacao({ tipo: 'ENTRADA' }));
  });

  it('is a list of the active usuários with typing, not a free text field', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.click(campo());

    expect(
      await screen.findByRole('option', { name: 'Ana Souza' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Bruno Lima' }),
    ).toBeInTheDocument();
  });

  it('filters the options as you type, ignoring case and accents', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.type(campo(), 'ANA');

    expect(
      await screen.findByRole('option', { name: 'Ana Souza' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: 'Bruno Lima' }),
    ).not.toBeInTheDocument();
  });

  it('never offers to create a responsável: usuários are created only in the user management', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.type(campo(), 'Fulano');

    expect(
      screen.queryByRole('option', { name: /Criar/ }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText(
        /Nenhum usuário com esse nome\. Usuários são criados na gestão de usuários/,
      ),
    ).toBeInTheDocument();
  });

  it('sends the chosen usuário as the responsável', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.click(campo());
    await user.click(await screen.findByRole('option', { name: 'Bruno Lima' }));
    await user.click(registrarSaida());

    await waitFor(() =>
      expect(saida).toHaveBeenCalledWith({
        idempotencyKey: expect.any(String),
        createSaidaDto: expect.objectContaining({ responsavel: 'Bruno Lima' }),
      }),
    );
  });

  it('works with the keyboard: arrows and Enter choose a usuário', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.click(campo());
    await screen.findByRole('option', { name: 'Ana Souza' });
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');

    expect(campo()).toHaveValue('Bruno Lima');
  });

  it('text that matches nobody is refused: it says the usuário does not exist and nothing is saved', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.type(campo(), 'Fulano');
    await user.tab();

    expect(
      await screen.findByText(/O usuário “Fulano” não existe ou está inativo/),
    ).toBeInTheDocument();
    await user.click(registrarSaida());
    expect(saida).not.toHaveBeenCalled();
  });

  it('the refusal goes away when a real usuário is chosen, and then the save goes through', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);
    await user.type(campo(), 'Fulano');
    await user.tab();
    await screen.findByText(/não existe ou está inativo/);

    await user.click(campo());
    await user.click(await screen.findByRole('option', { name: 'Ana Souza' }));

    expect(
      screen.queryByText(/não existe ou está inativo/),
    ).not.toBeInTheDocument();
    await user.click(registrarSaida());
    await waitFor(() => expect(saida).toHaveBeenCalledTimes(1));
  });

  it('a name typed in full and left with Tab is taken as that usuário (case ignored), not as an error', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.type(campo(), 'ana souza');
    await user.tab();

    expect(campo()).toHaveValue('Ana Souza');
    expect(
      screen.queryByText(/não existe ou está inativo/),
    ).not.toBeInTheDocument();
    await user.click(registrarSaida());
    await waitFor(() =>
      expect(saida).toHaveBeenCalledWith({
        idempotencyKey: expect.any(String),
        createSaidaDto: expect.objectContaining({ responsavel: 'Ana Souza' }),
      }),
    );
  });

  it('erasing the typed text is not an error: the field is optional', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.type(campo(), 'Fu');
    await user.clear(campo());
    await user.tab();

    expect(
      screen.queryByText(/não existe ou está inativo/),
    ).not.toBeInTheDocument();
    await user.click(registrarSaida());
    await waitFor(() =>
      expect(saida).toHaveBeenCalledWith({
        idempotencyKey: expect.any(String),
        createSaidaDto: expect.objectContaining({ responsavel: undefined }),
      }),
    );
  });

  it('with no responsável chosen the movement is saved without one', async () => {
    const user = userEvent.setup();
    await prepararSaida(user);

    await user.click(registrarSaida());

    await waitFor(() =>
      expect(saida).toHaveBeenCalledWith({
        idempotencyKey: expect.any(String),
        createSaidaDto: expect.objectContaining({ responsavel: undefined }),
      }),
    );
  });

  it('is the same field on the entrada screen', async () => {
    const user = userEvent.setup();
    renderEntrada();
    await screen.findByText('RES-10K');
    await user.type(screen.getByLabelText(/^Quantidade/), '5');

    await user.click(campo());
    await user.click(await screen.findByRole('option', { name: 'Ana Souza' }));
    await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));

    await waitFor(() =>
      expect(entrada).toHaveBeenCalledWith({
        idempotencyKey: expect.any(String),
        createEntradaDto: expect.objectContaining({ responsavel: 'Ana Souza' }),
      }),
    );
    expect(
      screen.getByText(/Quem entregou o material \(usuário cadastrado\)\./),
    ).toBeInTheDocument();
  });

  it('the server is the authority: if it refuses the name (422), the message is shown', async () => {
    const user = userEvent.setup();
    const { httpError } = await import('../test/fixtures');
    saida.mockRejectedValue(
      httpError(422, {
        statusCode: 422,
        error: 'RESPONSAVEL_INEXISTENTE',
        message: 'O usuário "Ana Souza" não existe ou está inativo.',
      }),
    );
    await prepararSaida(user);
    await user.click(campo());
    await user.click(await screen.findByRole('option', { name: 'Ana Souza' }));

    await user.click(registrarSaida());

    expect(
      await screen.findByText(/não existe ou está inativo/),
    ).toBeInTheDocument();
  });
});
