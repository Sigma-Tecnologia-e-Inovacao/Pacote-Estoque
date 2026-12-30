import { screen } from '@testing-library/react';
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

const entrada = api.movimentacoesApi.movimentacoesControllerEntrada;
const MENSAGEM = /Informe um número inteiro, sem vírgula nem ponto/;

/**
 * F-01: quantity and volume are whole numbers, whatever the unit; the field
 * never changes what was typed without saying so.
 */
describe('Lançamentos: só número inteiro na quantidade e no volume (F-01)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    entrada.mockResolvedValue(makeMovimentacao({ tipo: 'ENTRADA' }));
  });

  const abrir = async (unidade: string) => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 10, unidade }),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      </Routes>,
      { route: '/entrada?itemId=1' },
    );
    await screen.findByText('RES-10K');
    const campo = screen.getByLabelText(/^Quantidade/);
    await user.clear(campo);
    return { user, campo };
  };

  const registrar = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: 'Registrar entrada' }));

  it.each(['UN', 'm'])(
    'unidade %s: "2,5" fica como foi digitado, recebe mensagem e não lança (antes virava 25 ou era aceito)',
    async unidade => {
      const { user, campo } = await abrir(unidade);

      await user.type(campo, '2,5');

      expect(campo).toHaveValue('2,5');
      expect(await screen.findByText(MENSAGEM)).toBeVisible();
      await registrar(user);
      expect(entrada).not.toHaveBeenCalled();
      expect(campo).toHaveValue('2,5');
    },
  );

  it.each(['1,2345', '1.234', '2.5', '3,'])(
    '"%s" é recusado com mensagem, sem alterar o texto',
    async texto => {
      const { user, campo } = await abrir('kg');

      await user.type(campo, texto);

      expect(campo).toHaveValue(texto);
      await registrar(user);
      expect(entrada).not.toHaveBeenCalled();
      expect(screen.getByText(MENSAGEM)).toBeVisible();
    },
  );

  it.each(['UN', 'kg'])(
    'unidade %s: o número inteiro é aceito e enviado como foi digitado',
    async unidade => {
      const { user, campo } = await abrir(unidade);

      await user.type(campo, '25');
      await registrar(user);

      await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(1));
      expect(entrada.mock.calls[0][0].createEntradaDto.quantidade).toBe(25);
    },
  );

  it('o campo avisa que o teclado é numérico (sem vírgula)', async () => {
    const { campo } = await abrir('m');

    expect(campo).toHaveAttribute('inputmode', 'numeric');
  });

  it('volume decimal também é recusado, sem cortar o que foi digitado', async () => {
    const { user, campo } = await abrir('m');
    await user.type(campo, '2');
    const volume = screen.getByRole('textbox', { name: /^Volume/ });

    await user.type(volume, '1,5');
    await registrar(user);

    expect(volume).toHaveValue('1,5');
    expect(entrada).not.toHaveBeenCalled();
    expect(screen.getByText(MENSAGEM)).toBeVisible();
  });

  it('volume inteiro é aceito', async () => {
    const { user, campo } = await abrir('m');
    await user.type(campo, '2');
    await user.type(screen.getByRole('textbox', { name: /^Volume/ }), '3');

    await registrar(user);

    await vi.waitFor(() => expect(entrada).toHaveBeenCalledTimes(1));
    expect(entrada.mock.calls[0][0].createEntradaDto.volume).toBe(3);
  });
});
