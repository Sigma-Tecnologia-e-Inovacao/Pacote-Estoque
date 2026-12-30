import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import { makeItem, makeLogado, makeResumo } from '../../test/fixtures';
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

function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="local">{`${pathname}${search}`}</output>;
}

const page = (items: ReturnType<typeof makeItem>[]) => ({
  items,
  meta: { page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 },
});

const renderLista = (route = '/itens', usuario = makeLogado()) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/itens" element={<ItensList />} />
      </Routes>
      <Where />
    </>,
    { route, usuario },
  );

const local = () => screen.getByLabelText('local').textContent;
const ultimaConsulta = () =>
  api.itensApi.itensControllerList.mock.calls.at(-1)?.[0];

describe('Lista de itens: nota fiscal, miniatura e permissões', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.movimentacoesApi.movimentacoesControllerResumo.mockResolvedValue(
      makeResumo(),
    );
    api.itensApi.itensControllerList.mockResolvedValue(
      page([
        makeItem({
          id: 1,
          codigo: 'RES-10K',
          temImagem: true,
          imagemNome: 'foto.png',
          imagemAtualizadaEm: new Date('2026-10-01T10:00:00Z'),
        }),
        makeItem({ id: 2, codigo: 'CAP-100N', descricao: 'Capacitor' }),
      ]),
    );
  });

  describe('filtro por nota fiscal', () => {
    it('searches by partial number, on the server, together with the other filters', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      await user.type(screen.getByLabelText('Buscar'), 'res');
      await user.type(screen.getByLabelText('Nota fiscal'), '123');

      await vi.waitFor(() =>
        expect(ultimaConsulta()).toMatchObject({
          busca: 'res',
          notaFiscal: '123',
        }),
      );
      expect(local()).toContain('nf=123');
      expect(local()).toContain('busca=res');
    });

    it('is read from the URL, so a link keeps the filter', async () => {
      renderLista('/itens?nf=555');

      expect(await screen.findByLabelText('Nota fiscal')).toHaveValue('555');
      expect(ultimaConsulta()).toMatchObject({ notaFiscal: '555' });
    });

    it('is cleared together with the other filters', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerList.mockResolvedValue(page([]));
      renderLista('/itens?nf=555&busca=abc');
      await screen.findByText('Nenhum item encontrado');

      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

      expect(screen.getByLabelText('Nota fiscal')).toHaveValue('');
      expect(screen.getByLabelText('Buscar')).toHaveValue('');
      expect(local()).toBe('/itens');
      await vi.waitFor(() =>
        expect(ultimaConsulta().notaFiscal).toBeUndefined(),
      );
    });
  });

  describe('filtro por número de série', () => {
    it('searches by partial serial number, on the server, together with the other filters', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      await user.type(screen.getByLabelText('Buscar'), 'res');
      await user.type(screen.getByLabelText('Número de série'), 'sn-9');

      await vi.waitFor(() =>
        expect(ultimaConsulta()).toMatchObject({
          busca: 'res',
          numeroSerie: 'sn-9',
        }),
      );
      expect(local()).toContain('serie=sn-9');
    });

    it('is read from the URL and cleared together with the other filters', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerList.mockResolvedValue(page([]));
      renderLista('/itens?serie=777&nf=555');
      await screen.findByText('Nenhum item encontrado');

      expect(await screen.findByLabelText('Número de série')).toHaveValue(
        '777',
      );
      expect(ultimaConsulta()).toMatchObject({
        numeroSerie: '777',
        notaFiscal: '555',
      });

      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

      expect(screen.getByLabelText('Número de série')).toHaveValue('');
      expect(local()).toBe('/itens');
      await vi.waitFor(() =>
        expect(ultimaConsulta().numeroSerie).toBeUndefined(),
      );
    });
  });

  describe('miniatura', () => {
    it('shows the picture of items that have one and a placeholder for the others', async () => {
      renderLista();
      await screen.findByText('RES-10K');

      const foto = screen.getByAltText('Imagem do item RES-10K');
      expect(foto).toHaveAttribute(
        'src',
        expect.stringMatching(/\/v1\/itens\/1\/imagem\?v=\d+$/),
      );
      expect(screen.getAllByRole('img', { name: 'Sem imagem' })).toHaveLength(
        1,
      );
    });
  });

  describe('permissões', () => {
    it('Editor and Admin see the register and movement buttons', async () => {
      renderLista('/itens', makeLogado({ perfil: Perfil.Editor }));
      await screen.findByText('RES-10K');

      for (const nome of ['Cadastrar item', 'Lançar entrada', 'Lançar saída']) {
        expect(screen.getByRole('button', { name: nome })).toBeInTheDocument();
      }
    });

    it('Visualizador only consults: no register or movement buttons, and the row menu offers only the history', async () => {
      const user = userEvent.setup();
      renderLista('/itens', makeLogado({ perfil: Perfil.Visualizador }));
      await screen.findByText('RES-10K');

      for (const nome of ['Cadastrar item', 'Lançar entrada', 'Lançar saída']) {
        expect(
          screen.queryByRole('button', { name: nome }),
        ).not.toBeInTheDocument();
      }
      expect(
        screen.queryByRole('button', { name: /^Ações/ }),
      ).not.toBeInTheDocument();
      await user.click(screen.getByText('Resistor 10k 1/4W'));
      expect(
        await screen.findByRole('menuitem', { name: /^Histórico/ }),
      ).toBeInTheDocument();
      // Histórico e Etiqueta (só leem o cadastro).
      expect(screen.getAllByRole('menuitem')).toHaveLength(2);
      for (const oculta of [/^Editar/, /^Entrada/, /^Saída/]) {
        expect(
          screen.queryByRole('menuitem', { name: oculta }),
        ).not.toBeInTheDocument();
      }
    });
  });
});
