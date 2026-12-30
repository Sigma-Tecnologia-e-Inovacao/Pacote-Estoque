import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PreviaExclusaoResponseDto } from '../api/generated';
import { httpError, makeMovimentacao } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { ExcluirItem } from './ExcluirItem';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerPreviaExclusao: vi.fn(),
    itensControllerRemove: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
  },
}));
vi.mock('../api/client', () => api);

const baixar = vi.hoisted(() => vi.fn());
vi.mock('../lib/exportar', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/exportar')>()),
  baixarArquivo: baixar,
}));

const ITEM = {
  id: 1,
  codigo: 'RES-10K',
  descricao: 'Resistor 10k 1/4W',
};

const makePrevia = (
  overrides: Partial<PreviaExclusaoResponseDto> = {},
): PreviaExclusaoResponseDto => ({
  codigo: 'RES-10K',
  descricao: 'Resistor 10k 1/4W',
  saldo: 5,
  unidade: 'UN',
  volume: 0,
  movimentacoes: 12,
  projetos: [],
  temImagem: true,
  temManual: true,
  bloqueado: false,
  ...overrides,
});

const onClose = vi.fn();
const onExcluido = vi.fn();

const renderDialogo = () =>
  renderWithProviders(
    <ExcluirItem item={ITEM} onClose={onClose} onExcluido={onExcluido} />,
  );

const abrir = () =>
  screen.findByRole('dialog', { name: 'Excluir item e histórico' });

const botaoExcluir = (dialogo: HTMLElement) =>
  within(dialogo).getByRole('button', { name: 'Excluir definitivamente' });

describe('Exclusão de item com o histórico — diálogo', () => {
  // jsdom has no modal <dialog>: the polyfill only toggles `open`.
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
    api.itensApi.itensControllerPreviaExclusao.mockResolvedValue(makePrevia());
    api.itensApi.itensControllerRemove.mockResolvedValue(undefined);
  });

  it('shows what will be erased: code, description, movements, balance, files and the warning', async () => {
    renderDialogo();
    const dialogo = await abrir();

    expect(
      await within(dialogo).findByText(/Movimentações do histórico/),
    ).toHaveTextContent('apagadas: 12');
    expect(within(dialogo).getByText('RES-10K')).toBeInTheDocument();
    expect(within(dialogo).getByText(/Resistor 10k 1\/4W/)).toBeInTheDocument();
    // Balance above zero is stressed, in the list and in the warning.
    expect(within(dialogo).getByText(/Saldo atual/)).toHaveTextContent(
      '5 UN (o item ainda tem estoque)',
    );
    expect(
      within(dialogo).getByText(/Arquivos que serão apagados/),
    ).toHaveTextContent('imagem e manual (PDF)');
    expect(
      within(dialogo).getByText('Esta ação não pode ser desfeita.'),
    ).toBeInTheDocument();
    expect(
      within(dialogo).getByText(/o item ainda tem 5 UN em estoque/),
    ).toBeInTheDocument();
    expect(api.itensApi.itensControllerPreviaExclusao).toHaveBeenCalledWith({
      id: 1,
    });
  });

  it('with a zero balance and no files, it does not stress the stock nor list files', async () => {
    api.itensApi.itensControllerPreviaExclusao.mockResolvedValue(
      makePrevia({ saldo: 0, temImagem: false, temManual: false }),
    );
    renderDialogo();
    const dialogo = await abrir();

    expect(await within(dialogo).findByText(/Saldo atual/)).toHaveTextContent(
      '0 UN',
    );
    expect(within(dialogo).queryByText(/ainda tem estoque/)).toBeNull();
    expect(
      within(dialogo).queryByText(/Arquivos que serão apagados/),
    ).toBeNull();
  });

  it('only enables "Excluir definitivamente" after the preview loads and the code is typed (the name works too, ignoring case)', async () => {
    const user = userEvent.setup();
    let resolver: (previa: PreviaExclusaoResponseDto) => void = () => {};
    api.itensApi.itensControllerPreviaExclusao.mockReturnValue(
      new Promise(resolve => {
        resolver = resolve;
      }),
    );
    renderDialogo();
    const dialogo = await abrir();

    // Preview still loading: nothing to confirm yet.
    expect(botaoExcluir(dialogo)).toBeDisabled();
    expect(within(dialogo).queryByRole('textbox')).toBeNull();

    resolver(makePrevia());
    const campo = await within(dialogo).findByRole('textbox', {
      name: 'Digite o código RES-10K para confirmar',
    });
    expect(botaoExcluir(dialogo)).toBeDisabled();

    await user.type(campo, 'RES-10');
    expect(botaoExcluir(dialogo)).toBeDisabled();

    await user.type(campo, 'k');
    expect(botaoExcluir(dialogo)).toBeEnabled();

    await user.clear(campo);
    await user.type(campo, 'resistor 10k 1/4w');
    expect(botaoExcluir(dialogo)).toBeEnabled();

    await user.clear(campo);
    await user.type(campo, 'outro');
    expect(botaoExcluir(dialogo)).toBeDisabled();
  });

  it('a double click sends one single request', async () => {
    const user = userEvent.setup();
    let concluir: () => void = () => {};
    api.itensApi.itensControllerRemove.mockReturnValue(
      new Promise<void>(resolve => {
        concluir = () => resolve();
      }),
    );
    renderDialogo();
    const dialogo = await abrir();
    await user.type(await within(dialogo).findByRole('textbox'), 'RES-10K');

    await user.dblClick(botaoExcluir(dialogo));

    expect(api.itensApi.itensControllerRemove).toHaveBeenCalledTimes(1);
    expect(api.itensApi.itensControllerRemove).toHaveBeenCalledWith({
      id: 1,
    });
    expect(botaoExcluir(dialogo)).toBeDisabled();
    concluir();
    await waitFor(() => expect(onExcluido).toHaveBeenCalledTimes(1));
  });

  it('a preview that is blocked lists the projects, has no confirmation field and cannot delete', async () => {
    api.itensApi.itensControllerPreviaExclusao.mockResolvedValue(
      makePrevia({
        bloqueado: true,
        projetos: [
          {
            id: 1,
            codigo: 'INOV067',
            nome: 'Esteira de contagem',
            ativo: true,
            bloqueia: true,
          },
          {
            id: 2,
            codigo: 'INOV075',
            nome: 'Bancada de testes',
            ativo: false,
            bloqueia: false,
          },
        ],
      }),
    );
    renderDialogo();
    const dialogo = await abrir();

    expect(
      await within(dialogo).findByText(/vinculado a projetos/),
    ).toBeInTheDocument();
    expect(within(dialogo).getByText('INOV067')).toBeInTheDocument();
    expect(
      within(dialogo).getByText(/Esteira de contagem/),
    ).toBeInTheDocument();
    expect(within(dialogo).getByText('INOV075')).toBeInTheDocument();
    // A project that was inactivated is listed, marked as such.
    expect(
      within(dialogo).getByText(/Bancada de testes.*\(inativo\)/),
    ).toBeInTheDocument();
    expect(within(dialogo).queryByRole('textbox')).toBeNull();
    expect(
      within(dialogo).queryByText('Esta ação não pode ser desfeita.'),
    ).toBeNull();
    expect(botaoExcluir(dialogo)).toBeDisabled();
    expect(api.itensApi.itensControllerRemove).not.toHaveBeenCalled();
  });

  it('with only inactive projects in the history it warns about them but lets the deletion go on', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerPreviaExclusao.mockResolvedValue(
      makePrevia({
        bloqueado: false,
        projetos: [
          {
            id: 2,
            codigo: 'INOV075',
            nome: 'Bancada de testes',
            ativo: false,
            bloqueia: false,
          },
        ],
      }),
    );
    renderDialogo();
    const dialogo = await abrir();

    // The link to the projects is still shown...
    expect(
      await within(dialogo).findByText(/ligadas a projetos já inativados/),
    ).toBeInTheDocument();
    expect(within(dialogo).getByText('INOV075')).toBeInTheDocument();
    // ...but it does not block: the confirmation is there and works.
    expect(
      within(dialogo).queryByText(/não pode ser excluído/),
    ).not.toBeInTheDocument();
    expect(botaoExcluir(dialogo)).toBeDisabled();
    await user.type(within(dialogo).getByRole('textbox'), 'RES-10K');
    expect(botaoExcluir(dialogo)).toBeEnabled();
    await user.click(botaoExcluir(dialogo));

    expect(api.itensApi.itensControllerRemove).toHaveBeenCalledWith({
      id: 1,
    });
  });

  it('without any projeto in the history shows no warning about projects', async () => {
    renderDialogo();
    const dialogo = await abrir();

    await within(dialogo).findByText('Esta ação não pode ser desfeita.');
    expect(
      within(dialogo).queryByText(/ligadas a projetos já inativados/),
    ).toBeNull();
  });

  it.each([
    [403, 'Sem permissão para excluir itens.'],
    [409, 'O item está vinculado a um projeto.'],
    [500, 'Erro interno do servidor.'],
  ])(
    'a %i from the API is shown in the dialog, saying nothing was deleted, and it stays open',
    async (status, message) => {
      const user = userEvent.setup();
      api.itensApi.itensControllerRemove.mockRejectedValue(
        httpError(status, { error: 'ERRO_DA_API', message }),
      );
      renderDialogo();
      const dialogo = await abrir();
      await user.type(await within(dialogo).findByRole('textbox'), 'RES-10K');

      await user.click(botaoExcluir(dialogo));

      expect(
        await within(dialogo).findByText(`${message} Nada foi apagado.`),
      ).toBeInTheDocument();
      expect(dialogo).toHaveAttribute('open');
      expect(onExcluido).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      // The user can try again.
      expect(botaoExcluir(dialogo)).toBeEnabled();
    },
  );

  it('exports the whole history (every page) as CSV before deleting', async () => {
    const user = userEvent.setup();
    api.itensApi.itemMovimentacoesControllerListarDoItem
      .mockResolvedValueOnce({
        items: [makeMovimentacao({ id: 1 }), makeMovimentacao({ id: 2 })],
        meta: { page: 1, pageSize: 100, totalItems: 3, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [makeMovimentacao({ id: 3 })],
        meta: { page: 2, pageSize: 100, totalItems: 3, totalPages: 2 },
      });
    renderDialogo();
    const dialogo = await abrir();
    await within(dialogo).findByText(/Movimentações do histórico/);

    await user.click(
      within(dialogo).getByRole('button', { name: 'Exportar histórico (CSV)' }),
    );

    await waitFor(() => expect(baixar).toHaveBeenCalledTimes(1));
    const chamadas =
      api.itensApi.itemMovimentacoesControllerListarDoItem.mock.calls;
    expect(chamadas.map(([params]) => params.page)).toEqual([1, 2]);
    expect(chamadas[0][0]).toMatchObject({ id: 1, pageSize: 100 });
    const [arquivo, nome] = baixar.mock.calls[0];
    expect(arquivo).toBeInstanceOf(Blob);
    expect(nome).toMatch(/^historico-RES-10K-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(
      await screen.findByText(/exportado \(3 linhas\)/),
    ).toBeInTheDocument();
    // Exporting deletes nothing and keeps the dialog open.
    expect(api.itensApi.itensControllerRemove).not.toHaveBeenCalled();
    expect(dialogo).toHaveAttribute('open');
  });

  it('says so when the export fails', async () => {
    const user = userEvent.setup();
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockRejectedValue(
      httpError(500, { error: 'ERRO', message: 'Falha ao ler o histórico.' }),
    );
    renderDialogo();
    const dialogo = await abrir();
    await within(dialogo).findByText(/Movimentações do histórico/);

    await user.click(
      within(dialogo).getByRole('button', { name: 'Exportar histórico (CSV)' }),
    );

    expect(
      await screen.findByText(
        'Não foi possível exportar: Falha ao ler o histórico.',
      ),
    ).toBeInTheDocument();
    expect(baixar).not.toHaveBeenCalled();
  });

  it('on success: invalidates the items and the movements (the bell alerts), says it and hands over', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderDialogo();
    const invalidar = vi.spyOn(queryClient, 'invalidateQueries');
    const dialogo = await abrir();
    await user.type(await within(dialogo).findByRole('textbox'), 'RES-10K');

    await user.click(botaoExcluir(dialogo));

    await waitFor(() => expect(onExcluido).toHaveBeenCalledTimes(1));
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['itens'] });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ['movimentacoes'] });
    expect(
      await screen.findByText(
        'Item RES-10K excluído, junto com o seu histórico.',
      ),
    ).toBeInTheDocument();
  });

  it('"Cancelar" and Esc close it without deleting', async () => {
    const user = userEvent.setup();
    renderDialogo();
    const dialogo = await abrir();

    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Esc is the dialog's `cancel` event.
    const cancelamento = new Event('cancel', { cancelable: true });
    fireEvent(dialogo, cancelamento);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(api.itensApi.itensControllerRemove).not.toHaveBeenCalled();
  });

  it('while the deletion runs, neither Esc nor "Cancelar" close it', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerRemove.mockReturnValue(new Promise(() => {}));
    renderDialogo();
    const dialogo = await abrir();
    await user.type(await within(dialogo).findByRole('textbox'), 'RES-10K');
    await user.click(botaoExcluir(dialogo));
    await waitFor(() =>
      expect(api.itensApi.itensControllerRemove).toHaveBeenCalledTimes(1),
    );

    const cancelamento = new Event('cancel', { cancelable: true });
    fireEvent(dialogo, cancelamento);

    expect(cancelamento.defaultPrevented).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    expect(
      within(dialogo).getByRole('button', { name: 'Cancelar' }),
    ).toBeDisabled();
  });
});
