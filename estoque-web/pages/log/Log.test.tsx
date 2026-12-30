import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, makeEventoLog, makeUsuario } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Log } from './Log';

const api = vi.hoisted(() => ({
  auditoriaApi: { auditoriaControllerListar: vi.fn() },
  usuariosApi: { usuariosControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const listar = api.auditoriaApi.auditoriaControllerListar;

const pagina = (
  items = [makeEventoLog()],
  meta: Partial<{ page: number; totalItems: number; totalPages: number }> = {},
) => ({
  items,
  meta: {
    page: 1,
    pageSize: 25,
    totalItems: items.length,
    totalPages: 1,
    ...meta,
  },
});

/** The first row, once the table has data (the name also appears in the user filter). */
const linhaCarregada = async () =>
  within(
    await screen.findByRole('table', { name: 'Log de atividades' }),
  ).findByText('Ana Souza');

const ultimaConsulta = () => listar.mock.calls.at(-1)?.[0];

describe('Log de atividades', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    listar.mockResolvedValue(pagina());
    api.usuariosApi.usuariosControllerFindAll.mockResolvedValue([
      makeUsuario({ id: 1, nome: 'Ana Souza' }),
      makeUsuario({ id: 2, nome: 'Bruno Lima' }),
    ]);
  });

  it('lists each record with date and time, who, the action, the affected record and what changed', async () => {
    listar.mockResolvedValue(
      pagina([
        makeEventoLog({
          id: 1,
          ocorridoEm: new Date(2026, 9, 20, 14, 30, 5),
          usuarioNome: 'Bruno Lima',
          acao: 'EDICAO',
          rotulo: 'RES-10K — Resistor 10k',
          resumo: 'Localização: de Gaveta 3 para Gaveta 4',
        }),
        makeEventoLog({
          id: 2,
          acao: 'EXCLUSAO',
          entidade: 'categoria',
          rotulo: 'Parafusos',
          resumo: 'Categoria excluída.',
        }),
      ]),
    );
    renderWithProviders(<Log />, { route: '/log' });

    const tabela = await screen.findByRole('table', {
      name: 'Log de atividades',
    });
    const linha = (await within(tabela).findByText('Bruno Lima')).closest(
      'tr',
    )!;
    expect(within(linha).getByText('20/10/2026 14:30')).toBeInTheDocument();
    expect(within(linha).getByText('Edição')).toBeInTheDocument();
    expect(
      within(linha).getByText('RES-10K — Resistor 10k'),
    ).toBeInTheDocument();
    expect(within(linha).getByText('Item')).toBeInTheDocument();
    expect(
      within(linha).getByText('Localização: de Gaveta 3 para Gaveta 4'),
    ).toBeInTheDocument();
    const outra = within(tabela).getByText('Parafusos').closest('tr')!;
    expect(within(outra).getByText('Exclusão')).toBeInTheDocument();
    expect(within(outra).getByText('Categoria')).toBeInTheDocument();
  });

  it('has no way to edit or delete a record: no action buttons in the table', async () => {
    renderWithProviders(<Log />, { route: '/log' });
    const tabela = await screen.findByRole('table', {
      name: 'Log de atividades',
    });
    await within(tabela).findByText('Ana Souza');

    expect(within(tabela).queryAllByRole('button')).toHaveLength(0);
    expect(
      screen.queryByRole('button', { name: /Editar|Excluir|Apagar/ }),
    ).toBeNull();
  });

  it('asks the first page, newest first as the server answers, with no filter', async () => {
    renderWithProviders(<Log />, { route: '/log' });
    await linhaCarregada();

    expect(ultimaConsulta()).toEqual({
      page: 1,
      pageSize: 25,
      de: undefined,
      ate: undefined,
      usuarioId: undefined,
      acao: undefined,
      entidade: undefined,
      busca: undefined,
    });
  });

  it('filters by user, type of action and kind of record', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Log />, { route: '/log' });
    await linhaCarregada();
    await screen.findByRole('option', { name: 'Bruno Lima' });

    await user.selectOptions(screen.getByLabelText('Usuário'), '2');
    await user.selectOptions(screen.getByLabelText('Tipo de ação'), 'EXCLUSAO');
    await user.selectOptions(
      screen.getByLabelText('Registro afetado'),
      'categoria',
    );

    await waitFor(() =>
      expect(ultimaConsulta()).toMatchObject({
        usuarioId: 2,
        acao: 'EXCLUSAO',
        entidade: 'categoria',
        page: 1,
      }),
    );
  });

  it('filters by period with date and time: the end covers the whole minute typed', async () => {
    renderWithProviders(<Log />, { route: '/log' });
    await linhaCarregada();

    fireEvent.change(screen.getByLabelText('De (data e hora)'), {
      target: { value: '2026-10-20T08:00' },
    });
    fireEvent.change(screen.getByLabelText('Até (data e hora)'), {
      target: { value: '2026-10-20T18:30' },
    });

    await waitFor(() =>
      expect(ultimaConsulta()).toMatchObject({
        de: new Date(2026, 9, 20, 8, 0, 0, 0).toISOString(),
        ate: new Date(2026, 9, 20, 18, 30, 59, 999).toISOString(),
      }),
    );
  });

  it('warns about an inverted period instead of asking the server', async () => {
    renderWithProviders(<Log />, { route: '/log' });
    await linhaCarregada();
    const chamadas = listar.mock.calls.length;

    fireEvent.change(screen.getByLabelText('Até (data e hora)'), {
      target: { value: '2026-10-20T08:00' },
    });
    fireEvent.change(screen.getByLabelText('De (data e hora)'), {
      target: { value: '2026-10-20T18:00' },
    });

    expect(
      await screen.findByText(/A data inicial é depois da data final/),
    ).toBeInTheDocument();
    expect(listar.mock.calls.length).toBe(chamadas + 1); // only the first change was valid
  });

  it('searches by text after a pause in typing', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Log />, { route: '/log' });
    await linhaCarregada();

    await user.type(screen.getByLabelText('Buscar'), 'botão');

    await waitFor(() =>
      expect(ultimaConsulta()).toMatchObject({ busca: 'botão' }),
    );
  });

  it('"Limpar filtros" brings every filter back to empty', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Log />, { route: '/log' });
    await linhaCarregada();
    await screen.findByRole('option', { name: 'Bruno Lima' });
    const limpar = screen.getByRole('button', { name: 'Limpar filtros' });
    expect(limpar).toBeDisabled();

    await user.selectOptions(screen.getByLabelText('Usuário'), '2');
    await user.click(limpar);

    expect(screen.getByLabelText('Usuário')).toHaveValue('');
    await waitFor(() =>
      expect(ultimaConsulta()).toMatchObject({ usuarioId: undefined }),
    );
  });

  it('goes to the next page and starts over from page 1 when a filter changes', async () => {
    const user = userEvent.setup();
    listar.mockResolvedValue(
      pagina([makeEventoLog()], { totalItems: 60, totalPages: 3 }),
    );
    renderWithProviders(<Log />, { route: '/log' });
    await linhaCarregada();

    await user.click(
      screen.getByRole('button', { name: /Próxima|próxima|›|Next/ }),
    );
    await waitFor(() => expect(ultimaConsulta()).toMatchObject({ page: 2 }));

    await user.selectOptions(screen.getByLabelText('Tipo de ação'), 'SAIDA');
    await waitFor(() =>
      expect(ultimaConsulta()).toMatchObject({ page: 1, acao: 'SAIDA' }),
    );
  });

  it('says so when there is nothing, with and without filters', async () => {
    const user = userEvent.setup();
    listar.mockResolvedValue(pagina([]));
    renderWithProviders(<Log />, { route: '/log' });

    expect(
      await screen.findByText('Ainda não há ações registradas.'),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Tipo de ação'), 'SAIDA');
    expect(
      await screen.findByText(
        'Nenhuma ação corresponde aos filtros escolhidos.',
      ),
    ).toBeInTheDocument();
  });

  it('does not show the notice about what the log keeps from before it existed', async () => {
    renderWithProviders(<Log />, { route: '/log' });
    await linhaCarregada();

    expect(screen.queryByText(/o que aconteceu antes/)).toBeNull();
    expect(screen.queryByText(/passou a existir/)).toBeNull();
  });

  it('shows the error of the server and offers to try again', async () => {
    const user = userEvent.setup();
    listar.mockRejectedValueOnce(
      httpError(500, { statusCode: 500, message: 'Erro interno do servidor.' }),
    );
    renderWithProviders(<Log />, { route: '/log' });

    expect(
      await screen.findByText('Não foi possível carregar o log'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    expect(await linhaCarregada()).toBeInTheDocument();
  });
});
