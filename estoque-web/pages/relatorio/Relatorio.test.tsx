import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, makeResumo, makeResumoComDados } from '../../test/fixtures';
import {
  CATEGORIAS,
  ESTOQUE,
  LOCALIZACOES,
  PAGINA_VAZIA,
  PROJETOS,
  saldo,
} from '../../test/relatorio';
import { renderWithProviders } from '../../test/render';
import { Relatorio } from './Relatorio';

const api = vi.hoisted(() => ({
  itensApi: { itensControllerSaldos: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerResumo: vi.fn(),
    movimentacoesControllerListar: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const saldos = api.itensApi.itensControllerSaldos;
const resumo = api.movimentacoesApi.movimentacoesControllerResumo;

const renderPagina = () =>
  renderWithProviders(<Relatorio />, { route: '/dashboard' });

/** The codes of the rows of the stock table, in the order on screen. */
const codigosDaTabela = () =>
  within(screen.getByRole('table', { name: 'Estoque atual por produto' }))
    .getAllByRole('row')
    .slice(1)
    .map(linha => linha.querySelector('.app-code')?.textContent);

const esperarEstoque = () =>
  screen.findByRole('table', { name: 'Estoque atual por produto' });

describe('Página Relatório', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    saldos.mockResolvedValue(ESTOQUE);
    resumo.mockResolvedValue(makeResumoComDados());
    api.movimentacoesApi.movimentacoesControllerListar.mockResolvedValue(
      PAGINA_VAZIA,
    );
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue(CATEGORIAS);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue(PROJETOS);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue(
      LOCALIZACOES,
    );
  });

  describe('layout', () => {
    it('has, top to bottom: header, indicators, Estoque atual and Movimentações', async () => {
      renderPagina();
      await esperarEstoque();

      const titulo = screen.getByRole('heading', {
        level: 1,
        name: 'Dashboard',
      });
      const indicadores = screen.getByRole('region', {
        name: 'Indicadores do relatório',
      });
      const estoque = screen.getByRole('heading', { name: 'Estoque atual' });
      const movimentacoes = screen.getByRole('heading', {
        name: 'Movimentações',
      });

      const antes = (a: Element, b: Element) =>
        Boolean(
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
      expect(antes(titulo, indicadores)).toBe(true);
      expect(antes(indicadores, estoque)).toBe(true);
      expect(antes(estoque, movimentacoes)).toBe(true);
    });

    it('the header has the subtitle, when it was updated and "Exportar relatório" on the right', async () => {
      renderPagina();
      await esperarEstoque();

      expect(
        screen.getByText(
          'Situação do estoque agora e movimentações de entrada e saída.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          /^Atualizado hoje, \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Exportar relatório' }),
      ).toBeEnabled();
    });

    it('no longer has the filter panel on top, the separate "below the minimum" card or the old tabs', async () => {
      renderPagina();
      await esperarEstoque();

      expect(
        screen.queryByText('Nenhum filtro ativo.'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', {
          name: 'Produtos abaixo do estoque mínimo',
        }),
      ).not.toBeInTheDocument();
      for (const antigo of ['Geral', 'Por projeto', 'Por localização']) {
        expect(
          screen.queryByRole('radio', { name: antigo }),
        ).not.toBeInTheDocument();
      }
      expect(
        screen.queryByRole('radio', { name: 'Lançamentos' }),
      ).not.toBeInTheDocument();
    });

    it('explains with an info icon (tooltip) instead of long texts under the titles', async () => {
      renderPagina();
      await esperarEstoque();

      expect(
        screen.getByRole('button', { name: 'Sobre o estoque atual' }),
      ).toHaveAccessibleDescription(/produtos baixados não aparecem/);
      expect(
        screen.getByRole('button', { name: 'Sobre as movimentações' }),
      ).toHaveAccessibleDescription(/não alteram a tabela de estoque/);
    });
  });

  describe('indicadores', () => {
    it('show the real counts: products (per unit), below the minimum, ran out', async () => {
      renderPagina();
      await esperarEstoque();

      const produtos = screen.getByLabelText('Produtos em estoque: 10');
      expect(
        within(produtos).getByText('9 em UN · 1 em KG'),
      ).toBeInTheDocument();
      const abaixo = screen.getByLabelText('Abaixo do mínimo: 2');
      expect(
        within(abaixo).getByText('Geram alerta e notificação'),
      ).toBeInTheDocument();
      const zerados = screen.getByLabelText('Zerados: 2');
      expect(
        within(zerados).getByText('Reponha ou baixe o cadastro'),
      ).toBeInTheDocument();
    });

    it('"Saldo de movimentações" is entradas minus saídas in ONE unit (the one with most items), never summed across units', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();

      // The summary has 150 UN in, 40 UN out and 8 MM in: UN is the unit with most items.
      const cartao = await screen.findByLabelText(
        'Saldo de movimentações: +110 UN',
      );
      expect(
        within(cartao).getByText('150 entradas · 40 saídas (12 meses)'),
      ).toBeInTheDocument();
      expect(
        screen.queryByLabelText(/Saldo de movimentações: \+118/),
      ).not.toBeInTheDocument();

      await user.selectOptions(await screen.findByLabelText('Unidade'), 'MM');

      expect(
        await screen.findByLabelText('Saldo de movimentações: +8 MM'),
      ).toBeInTheDocument();
    });

    it('with nothing below the minimum says "Tudo certo, nenhum alerta ativo"', async () => {
      saldos.mockResolvedValue([saldo({ estoqueMinimo: 1, quantidade: 5 })]);
      renderPagina();
      await esperarEstoque();

      const abaixo = screen.getByLabelText('Abaixo do mínimo: 0');
      expect(
        within(abaixo).getByText('Tudo certo, nenhum alerta ativo'),
      ).toBeInTheDocument();
    });

    it('without movements the balance is 0 and says so', async () => {
      resumo.mockResolvedValue(makeResumo());
      renderPagina();
      await esperarEstoque();

      expect(
        await screen.findByLabelText('Saldo de movimentações: 0'),
      ).toHaveTextContent('Sem movimentações (12 meses)');
    });

    it('a negative balance keeps its minus sign (more saídas than entradas)', async () => {
      resumo.mockResolvedValue(
        makeResumo({
          lancamentos: { entradas: 1, saidas: 1 },
          totais: [
            {
              unidade: 'UN',
              entradas: { lancamentos: 1, quantidade: 5, volume: 0 },
              saidas: { lancamentos: 1, quantidade: 20, volume: 0 },
            },
          ],
        }),
      );
      renderPagina();
      await esperarEstoque();

      expect(
        await screen.findByLabelText(/^Saldo de movimentações: -15 UN$/),
      ).toBeInTheDocument();
    });
  });

  describe('Estoque atual', () => {
    it('lists the ran-out products first, then the smallest balance, with the right badges', async () => {
      renderPagina();
      await esperarEstoque();

      // 7 rows at first: ran out (ties by code), then 2, 5, 8, 12, 20.
      expect(codigosDaTabela()).toEqual([
        'ZER-001',
        'ZER-KG',
        'ABX-001',
        'NOR-001',
        'NOR-002',
        'NOR-003',
        'NOR-004',
      ]);
      const tabela = screen.getByRole('table', {
        name: 'Estoque atual por produto',
      });
      const linhas = within(tabela).getAllByRole('row').slice(1);
      // A product that ran out is "Zerado" even if it also has a minimum.
      expect(within(linhas[0]).getByText('Zerado')).toBeInTheDocument();
      expect(within(linhas[1]).getByText('Zerado')).toBeInTheDocument();
      expect(
        within(linhas[2]).getByText('Abaixo do mínimo'),
      ).toBeInTheDocument();
      expect(within(linhas[3]).getByText('Normal')).toBeInTheDocument();
      expect(within(linhas[2]).getByText('2 UN')).toBeInTheDocument();
      expect(within(linhas[1]).getByText('0 KG')).toBeInTheDocument();
    });

    it('every row has the code, the name and an "Abrir item" link to the item history', async () => {
      renderPagina();
      await esperarEstoque();

      const link = screen.getByRole('link', { name: 'Abrir item ABX-001' });
      expect(link).toHaveAttribute('href', '/itens/3/historico');
      expect(screen.getByText('Cilindro')).toBeInTheDocument();
    });

    it('shows "Mostrando 7 de 10 produtos" and "Ver todos os 10" opens the rest, with no inner scroll', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();

      expect(
        screen.getByText('Mostrando 7 de 10 produtos'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Ver todos os 10' }));

      expect(codigosDaTabela()).toHaveLength(10);
      expect(
        screen.getByText('Mostrando 10 de 10 produtos'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Mostrar menos' }));
      expect(codigosDaTabela()).toHaveLength(7);
    });

    it('has no "Ver todos" when everything already fits', async () => {
      saldos.mockResolvedValue(ESTOQUE.slice(0, 3));
      renderPagina();
      await esperarEstoque();

      expect(screen.getByText('Mostrando 3 de 3 produtos')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^Ver todos os/ }),
      ).not.toBeInTheDocument();
    });

    it('warns in blue that only products with a defined minimum raise an alert', async () => {
      renderPagina();
      await esperarEstoque();

      expect(
        screen.getByText(
          'Só produtos com estoque mínimo definido geram alerta e notificação.',
        ),
      ).toBeInTheDocument();
    });

    it('can sort by a column (the balance) instead of the opening order', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();

      const saldoColuna = screen.getByRole('columnheader', { name: /Saldo/ });
      await user.click(within(saldoColuna).getByRole('button'));
      await user.click(within(saldoColuna).getByRole('button'));

      expect(codigosDaTabela()[0]).toBe('NOR-007');
    });

    it('shows an error with retry when the stock cannot be loaded', async () => {
      const user = userEvent.setup();
      saldos.mockRejectedValue(httpError(500, { message: 'Erro' }));
      renderPagina();

      expect(
        await screen.findByText('Não foi possível carregar o estoque'),
      ).toBeInTheDocument();
      saldos.mockResolvedValue(ESTOQUE);
      await user.click(
        screen.getByRole('button', { name: /Tentar novamente/ }),
      );

      expect(await esperarEstoque()).toBeInTheDocument();
    });
  });

  describe('filtros rápidos', () => {
    const chip = (nome: string) =>
      screen.getByRole('button', { name: new RegExp(`^${nome}`) });

    it('are Todos, Abaixo do mínimo, Zerados and Normais, each with its count', async () => {
      renderPagina();
      await esperarEstoque();

      expect(chip('Todos')).toHaveTextContent(/^Todoss*10$/);
      expect(chip('Abaixo do mínimo')).toHaveTextContent(
        /^Abaixo do mínimos*2$/,
      );
      expect(chip('Zerados')).toHaveTextContent(/^Zeradoss*2$/);
      expect(chip('Normais')).toHaveTextContent(/^Normaiss*7$/);
      expect(chip('Todos')).toHaveAttribute('aria-pressed', 'true');
    });

    it('"Zerados" keeps only the ran-out products, "Abaixo do mínimo" the ones under a defined minimum', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();

      await user.click(chip('Zerados'));
      expect(codigosDaTabela()).toEqual(['ZER-001', 'ZER-KG']);
      expect(chip('Zerados')).toHaveAttribute('aria-pressed', 'true');

      await user.click(chip('Abaixo do mínimo'));
      // ZER-KG ran out AND has a minimum: it raises an alert, so it is here too.
      expect(codigosDaTabela()).toEqual(['ZER-KG', 'ABX-001']);
      expect(screen.getByText('Mostrando 2 de 2 produtos')).toBeInTheDocument();
    });

    it('"Normais" keeps the products that neither ran out nor are under the minimum', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();

      await user.click(chip('Normais'));

      expect(codigosDaTabela()).toEqual([
        'NOR-001',
        'NOR-002',
        'NOR-003',
        'NOR-004',
        'NOR-005',
        'NOR-006',
        'NOR-007',
      ]);
    });

    it('"Abaixo do mínimo" with no products says "Tudo certo: nenhum produto abaixo do estoque mínimo."', async () => {
      const user = userEvent.setup();
      saldos.mockResolvedValue([saldo({ estoqueMinimo: 1, quantidade: 5 })]);
      renderPagina();
      await esperarEstoque();

      await user.click(chip('Abaixo do mínimo'));

      expect(
        screen.getByText(
          'Tudo certo: nenhum produto abaixo do estoque mínimo.',
        ),
      ).toBeInTheDocument();
    });

    it('an empty "Zerados" offers to go back to all the products', async () => {
      const user = userEvent.setup();
      saldos.mockResolvedValue([saldo({ quantidade: 5 })]);
      renderPagina();
      await esperarEstoque();

      await user.click(chip('Zerados'));
      expect(screen.getByText('Nenhum produto zerado.')).toBeInTheDocument();
      await user.click(
        screen.getByRole('button', { name: 'Ver todos os produtos' }),
      );

      expect(codigosDaTabela()).toEqual(['A-1']);
    });

    it('only cut the table: the API is not asked again', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();
      const chamadas = saldos.mock.calls.length;

      await user.click(chip('Zerados'));

      expect(saldos.mock.calls).toHaveLength(chamadas);
    });
  });

  describe('produto e categoria (no card Estoque atual)', () => {
    it('the stock asks for no filter at first, and the period is the last 12 months, by month', async () => {
      renderPagina();
      await esperarEstoque();

      expect(saldos.mock.calls[0][0]).toEqual({
        itemId: undefined,
        categoriaId: undefined,
      });
      expect(screen.getByRole('radio', { name: '12 meses' })).toBeChecked();
      expect(resumo.mock.calls[0][0]).toMatchObject({
        agrupar: 'MES',
        grupo: 'LOCALIZACAO',
      });
    });

    it('categoria acts on the stock AND on the movements', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();

      await user.click(screen.getByRole('combobox', { name: 'Categoria' }));
      await user.click(await screen.findByRole('option', { name: 'Sensores' }));

      await vi.waitFor(() => {
        expect(saldos.mock.calls.at(-1)?.[0].categoriaId).toBe(1);
        expect(resumo.mock.calls.at(-1)?.[0].categoriaId).toBe(1);
      });
    });

    it('produto acts on the stock AND on the movements, chosen from the typing list (no "create" option)', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();

      await user.type(screen.getByRole('combobox', { name: 'Produto' }), 'abx');
      expect(
        screen.queryByRole('option', { name: /Criar/ }),
      ).not.toBeInTheDocument();
      await user.click(await screen.findByRole('option', { name: /ABX-001/ }));

      await vi.waitFor(() => {
        expect(saldos.mock.calls.at(-1)?.[0].itemId).toBe(3);
        expect(resumo.mock.calls.at(-1)?.[0].itemId).toBe(3);
      });
    });

    it('with no product for them, offers to clear them (contextual button)', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarEstoque();
      await user.click(screen.getByRole('combobox', { name: 'Categoria' }));
      await user.click(await screen.findByRole('option', { name: 'Sensores' }));
      saldos.mockResolvedValue([]);
      await user.click(screen.getByRole('combobox', { name: 'Produto' }));
      await user.click(await screen.findByRole('option', { name: /ABX-001/ }));

      expect(
        await screen.findByText('Nenhum produto no estoque'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

      await vi.waitFor(() => {
        expect(saldos.mock.calls.at(-1)?.[0]).toEqual({
          itemId: undefined,
          categoriaId: undefined,
        });
      });
    });
  });
});
