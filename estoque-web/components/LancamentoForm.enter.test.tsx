import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeMovimentacao } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { LancamentoForm } from './LancamentoForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  usuariosApi: { usuariosControllerResponsaveis: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerEntrada: vi.fn(),
    movimentacoesControllerSaida: vi.fn(),
  },
}));
vi.mock('../api/client', () => api);

const renderTela = (rota: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
      <Route path="*" element={<span>outra tela</span>} />
    </Routes>,
    { route: rota },
  );

/**
 * What a browser does on Enter in a field: it clicks the FIRST submit button of
 * the form in tree order (a button with no `type` counts), and does nothing if
 * that one is disabled. (user-event submits the form directly, so it would not
 * show the bug.)
 */
const enterNoCampo = (form: HTMLFormElement) => {
  const padrao = form.querySelector<HTMLButtonElement>(
    'button:not([type]), button[type="submit"]',
  );
  if (padrao && !padrao.disabled) padrao.click();
};

/**
 * The Enter key must do what the "Registrar" button does. The form has more
 * than one button before it ("Trocar item", "Lançar entrada deste item"); with
 * no `type` they were submit buttons, so Enter clicked "Trocar item" and cleared
 * the item instead of saving.
 */
describe('Lançamentos: Enter finaliza o registro como o botão', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 10, unidade: 'UN' }),
    );
  });

  it.each([
    ['ENTRADA', '/entrada?itemId=1'],
    ['SAIDA', '/saida?itemId=1'],
  ] as const)(
    '%s: Enter registra uma vez, com os dados do botão, e o item continua escolhido',
    async (tipo, rota) => {
      const user = userEvent.setup();
      const enviar =
        tipo === 'ENTRADA'
          ? api.movimentacoesApi.movimentacoesControllerEntrada
          : api.movimentacoesApi.movimentacoesControllerSaida;
      enviar.mockResolvedValue(makeMovimentacao());
      renderTela(rota);
      await screen.findByText('RES-10K');
      const campo = screen.getByLabelText(/^Quantidade/);
      await user.clear(campo);
      await user.type(campo, '2');
      const form = campo.closest('form') as HTMLFormElement;

      enterNoCampo(form);

      await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
      const dto = enviar.mock.calls[0][0];
      expect(dto.createEntradaDto ?? dto.createSaidaDto).toMatchObject({
        itemId: 1,
        quantidade: 2,
      });
      // The item was not dropped from the movement: no item picker came back.
      expect(
        screen.queryByRole('combobox', { name: /^Item/ }),
      ).not.toBeInTheDocument();
      expect(screen.getByText('RES-10K')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Trocar item' }),
      ).toBeInTheDocument();
    },
  );

  it('Enter in an invalid form does not trade the item: it only shows the error', async () => {
    const user = userEvent.setup();
    renderTela('/entrada?itemId=1');
    await screen.findByText('RES-10K');
    const campo = screen.getByLabelText(/^Quantidade/);
    await user.clear(campo);

    enterNoCampo(campo.closest('form') as HTMLFormElement);

    expect(
      screen.queryByRole('combobox', { name: /^Item/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('RES-10K')).toBeInTheDocument();
    expect(
      api.movimentacoesApi.movimentacoesControllerEntrada,
    ).not.toHaveBeenCalled();
  });

  it('Enter on a saída with no balance does not trade the item or jump to the entrada', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 0, unidade: 'UN' }),
    );
    renderTela('/saida?itemId=1');
    await screen.findByText('RES-10K');
    const form = screen
      .getByLabelText(/^Quantidade/)
      .closest('form') as HTMLFormElement;

    enterNoCampo(form);

    expect(screen.getByText('RES-10K')).toBeInTheDocument();
    expect(screen.queryByText('outra tela')).not.toBeInTheDocument();
    expect(
      api.movimentacoesApi.movimentacoesControllerSaida,
    ).not.toHaveBeenCalled();
  });

  it.each([
    ['ENTRADA', '/entrada?itemId=1'],
    ['SAIDA', '/saida?itemId=1'],
  ] as const)(
    '%s: the first submit button of the form is "Registrar"; the others are plain buttons',
    async (_tipo, rota) => {
      renderTela(rota);
      await screen.findByText('RES-10K');

      const form = screen
        .getByRole('button', { name: /^Registrar/ })
        .closest('form') as HTMLFormElement;
      const primeiro = form.querySelector(
        'button:not([type]), button[type="submit"]',
      );

      expect(primeiro).toHaveTextContent(/^Registrar/);
      expect(
        screen.getByRole('button', { name: 'Trocar item' }),
      ).toHaveAttribute('type', 'button');
    },
  );
});
