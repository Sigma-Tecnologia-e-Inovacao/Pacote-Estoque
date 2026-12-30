import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  httpError,
  makeMovimentacao,
  makeResumo,
  makeResumoComDados,
} from '../../test/fixtures';
import {
  CATEGORIAS,
  ESTOQUE,
  LOCALIZACOES,
  PROJETOS,
} from '../../test/relatorio';
import { formatYmd } from '../../lib/report';
import { escolherLocal } from '../../test/arvore';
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
  localizacoesApi: { localizacoesControllerFindAll: vi.fn(), localizacoesControllerArvore: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const resumo = api.movimentacoesApi.movimentacoesControllerResumo;
const listar = api.movimentacoesApi.movimentacoesControllerListar;

const renderPagina = () =>
  renderWithProviders(<Relatorio />, { route: '/dashboard' });

const paginaDeMovimentos = (items = [makeMovimentacao()]) => ({
  items,
  meta: { page: 1, pageSize: 50, totalItems: items.length, totalPages: 1 },
});

const TITULO_GRAFICO = /^Entradas versus saídas por mês/;

/** First day of the month `atras` months before today, as the API labels months. */
const mes = (atras: number) => {
  const hoje = new Date();
  return formatYmd(new Date(hoje.getFullYear(), hoje.getMonth() - atras, 1));
};

const linhaMes = (
  atras: number,
  tipo: 'ENTRADA' | 'SAIDA',
  quantidade: number,
  unidade = 'UN',
) => ({
  periodo: mes(atras),
  unidade,
  tipo,
  lancamentos: 1,
  quantidade,
  volume: 0,
});

const totais = (entradas: number, saidas: number, unidade = 'UN') => ({
  unidade,
  entradas: { lancamentos: 1, quantidade: entradas, volume: 0 },
  saidas: { lancamentos: 1, quantidade: saidas, volume: 0 },
});

const linhaGrupo = (
  chave: string | null,
  rotulo: string,
  tipo: 'ENTRADA' | 'SAIDA',
  quantidade: number,
) => ({
  chave,
  rotulo,
  unidade: 'UN',
  tipo,
  lancamentos: 1,
  quantidade,
  volume: 0,
});

/**
 * Answers like the real API: by day for "Histórico por dia", by month for the
 * chart and the indicator (echoing the grouping that was asked for).
 */
const responder = ({
  meses = makeResumoComDados(),
  porGrupo = [],
}: {
  meses?: ReturnType<typeof makeResumo>;
  porGrupo?: ReturnType<typeof linhaGrupo>[];
} = {}) =>
  resumo.mockImplementation(async params =>
    params?.agrupar === 'DIA'
      ? makeResumoComDados()
      : {
          ...meses,
          grupo: params?.grupo ?? 'GERAL',
          porGrupo: params?.grupo && params.grupo !== 'GERAL' ? porGrupo : [],
        },
  );

/** Months of data in UN: this month (100 in, 30 out) and two months ago (20 in). */
const mesesComDados = () =>
  makeResumo({
    lancamentos: { entradas: 2, saidas: 1 },
    totais: [totais(120, 30)],
    serie: [
      linhaMes(0, 'ENTRADA', 100),
      linhaMes(0, 'SAIDA', 30),
      linhaMes(2, 'ENTRADA', 20),
    ],
  });

describe('Página Relatório — Movimentações', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    api.itensApi.itensControllerSaldos.mockResolvedValue(ESTOQUE);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue(CATEGORIAS);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue(PROJETOS);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue(
      LOCALIZACOES,
    );
    // O filtro de local usa a árvore COM inativos (um lançamento antigo pode estar num local desativado).
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue({
      itens: LOCALIZACOES.map(l => ({ ...l, filhos: [] })),
    });
    listar.mockResolvedValue(paginaDeMovimentos());
    responder();
  });

  describe('período e filtros', () => {
    it('asks the API for the real movements, cut by month, in the browser time zone', async () => {
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });

      const params = resumo.mock.calls[0][0];
      expect(params.agrupar).toBe('MES');
      expect(params.de).toMatch(/^\d{4}-\d{2}-01$/);
      expect(params.fusoHorario).toBeTruthy();
      expect(params.projetoId).toBeUndefined();
    });

    it('the period is in the header of Movimentações and sends the new start date', async () => {
      const user = userEvent.setup();
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });
      expect(screen.getByRole('radio', { name: '12 meses' })).toBeChecked();

      await user.click(screen.getByRole('radio', { name: '7 dias' }));

      await vi.waitFor(() =>
        expect(resumo.mock.calls.at(-1)?.[0].de).toMatch(/^\d{4}-\d{2}-\d{2}$/),
      );
      expect(resumo.mock.calls.at(-1)?.[0].de).not.toMatch(/-01$/);
    });

    it('"Tudo" asks with no start date', async () => {
      const user = userEvent.setup();
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });

      await user.click(screen.getByRole('radio', { name: 'Tudo' }));

      await vi.waitFor(() =>
        expect(resumo.mock.calls.at(-1)?.[0].de).toBeUndefined(),
      );
    });

    it('projeto, localização and nota fiscal are behind the "Filtros" button, with a counter', async () => {
      const user = userEvent.setup();
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });

      expect(screen.queryByLabelText('Nota fiscal')).not.toBeInTheDocument();
      const botao = screen.getByRole('button', { name: /^Filtros/ });
      expect(botao).toHaveAttribute('aria-expanded', 'false');
      expect(within(botao).getByLabelText('0 ativos')).toBeInTheDocument();

      await user.click(botao);

      expect(botao).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('combobox', { name: 'Projeto' })).toBeVisible();
      expect(
        screen.getByRole('combobox', { name: 'Localização' }),
      ).toBeVisible();
      expect(screen.getByLabelText('Nota fiscal')).toBeVisible();
    });

    it('projeto, localização and nota fiscal act on the movements only: the stock is not asked again', async () => {
      const user = userEvent.setup();
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });
      const chamadasDoEstoque =
        api.itensApi.itensControllerSaldos.mock.calls.length;

      await user.click(screen.getByRole('button', { name: /^Filtros/ }));
      await user.click(screen.getByRole('combobox', { name: 'Projeto' }));
      await user.click(await screen.findByRole('option', { name: /INOV067/ }));
      // O filtro de local abre a árvore num modal; 'Gaveta 3' é um local de cima, então se escolhe na primeira linha.
      await escolherLocal(user, 'Localização', ['Gaveta 3']);
      await user.type(screen.getByLabelText('Nota fiscal'), '123');

      await vi.waitFor(() =>
        expect(resumo.mock.calls.at(-1)?.[0]).toMatchObject({
          projetoId: 1,
          localizacaoId: 1,
          notaFiscal: '123',
        }),
      );
      expect(
        api.itensApi.itensControllerSaldos.mock.calls.slice(chamadasDoEstoque),
      ).toHaveLength(0);
      expect(
        screen.getByRole('button', { name: /^Filtros/ }),
      ).toHaveTextContent('3');
      // The by-day history carries them too.
      await vi.waitFor(() => {
        const porDia = resumo.mock.calls
          .map(([params]) => params)
          .filter(params => params.agrupar === 'DIA')
          .at(-1);
        expect(porDia).toMatchObject({
          projetoId: 1,
          localizacaoId: 1,
          notaFiscal: '123',
        });
      });
    });

    it('"Só histórico sem endereço" filtra pelo que não mexeu em endereço, trava o local e limpa com os outros filtros', async () => {
      const user = userEvent.setup();
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });
      await user.click(screen.getByRole('button', { name: /^Filtros/ }));
      await escolherLocal(user, 'Localização', ['Gaveta 3']);
      await vi.waitFor(() =>
        expect(resumo.mock.calls.at(-1)?.[0]).toMatchObject({ localizacaoId: 1 }),
      );

      await user.click(
        screen.getByRole('checkbox', { name: 'Só histórico sem endereço' }),
      );

      await vi.waitFor(() => {
        const ultima = resumo.mock.calls.at(-1)?.[0];
        expect(ultima).toMatchObject({ semEndereco: true });
        expect(ultima.localizacaoId).toBeUndefined();
      });
      expect(screen.getByRole('combobox', { name: 'Localização' })).toBeDisabled();
      expect(
        within(screen.getByRole('button', { name: /^Filtros/ })).getByLabelText('1 ativos'),
      ).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

      expect(
        screen.getByRole('checkbox', { name: 'Só histórico sem endereço' }),
      ).not.toBeChecked();
      await vi.waitFor(() =>
        expect(resumo.mock.calls.at(-1)?.[0].semEndereco).toBeUndefined(),
      );
    });

    it('"Limpar filtros" inside the panel clears the three and empties the nota fiscal', async () => {
      const user = userEvent.setup();
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });
      await user.click(screen.getByRole('button', { name: /^Filtros/ }));
      expect(
        screen.getByRole('button', { name: 'Limpar filtros' }),
      ).toBeDisabled();

      await user.type(screen.getByLabelText('Nota fiscal'), '987');
      await vi.waitFor(() =>
        expect(
          within(
            screen.getByRole('button', { name: /^Filtros/ }),
          ).getByLabelText('1 ativos'),
        ).toBeInTheDocument(),
      );
      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

      expect(screen.getByLabelText('Nota fiscal')).toHaveValue('');
      await vi.waitFor(() =>
        expect(resumo.mock.calls.at(-1)?.[0].notaFiscal).toBeUndefined(),
      );
    });
  });

  describe('sem dados', () => {
    beforeEach(() => resumo.mockResolvedValue(makeResumo()));

    it('shows a clear empty state instead of inventing numbers', async () => {
      renderPagina();

      expect(
        await screen.findByText('Sem movimentações no período'),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          'Não há entradas nem saídas registradas no período escolhido.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('group', { name: /Gráfico/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Histórico por dia' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('Sem dados neste agrupamento'),
      ).not.toBeInTheDocument();
    });

    it('"Ver todo o período" widens the period to all time', async () => {
      const user = userEvent.setup();
      renderPagina();

      await user.click(
        await screen.findByRole('button', { name: 'Ver todo o período' }),
      );

      expect(screen.getByRole('radio', { name: 'Tudo' })).toBeChecked();
      await vi.waitFor(() =>
        expect(resumo.mock.calls.at(-1)?.[0].de).toBeUndefined(),
      );
    });

    it('with other filters active, says they are the reason and offers to clear them', async () => {
      const user = userEvent.setup();
      renderPagina();
      await screen.findByText('Sem movimentações no período');
      await user.click(screen.getByRole('radio', { name: 'Tudo' }));
      await user.click(screen.getByRole('button', { name: /^Filtros/ }));
      await user.click(screen.getByRole('combobox', { name: 'Projeto' }));
      await user.click(await screen.findByRole('option', { name: /INOV067/ }));

      expect(
        await screen.findByText(
          'Não há entradas nem saídas com os filtros escolhidos, no período escolhido.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Ver todo o período' }),
      ).not.toBeInTheDocument();
      // The empty state comes after the panel: its button is the last one.
      const botoes = screen.getAllByRole('button', { name: 'Limpar filtros' });
      await user.click(botoes[botoes.length - 1]);

      await vi.waitFor(() =>
        expect(resumo.mock.calls.at(-1)?.[0].projetoId).toBeUndefined(),
      );
      expect(screen.getByRole('radio', { name: 'Tudo' })).toBeChecked();
    });

    it('shows an error with retry when the report cannot be loaded', async () => {
      const user = userEvent.setup();
      resumo.mockRejectedValueOnce(
        httpError(500, { message: 'Internal server error' }),
      );
      responder();
      renderPagina();

      expect(
        await screen.findByText('Não foi possível carregar o relatório'),
      ).toBeInTheDocument();
      await user.click(
        screen.getByRole('button', { name: /Tentar novamente/ }),
      );

      expect(
        await screen.findByRole('heading', { name: TITULO_GRAFICO }),
      ).toBeInTheDocument();
    });
  });

  describe('gráfico mensal', () => {
    it('is one chart of entradas versus saídas by month, in the unit with most items, with a legend', async () => {
      responder({ meses: mesesComDados() });
      renderPagina();

      expect(
        await screen.findByRole('heading', {
          name: /^Entradas versus saídas por mês · quantidade \(UN\)/,
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('group', {
          name: 'Gráfico: entradas e saídas por mês',
        }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('list', { name: 'Legenda' })).toHaveLength(1);
    });

    it('drops the old pieces: day/week buttons, the two total cards and the two-bar chart', async () => {
      responder({ meses: mesesComDados() });
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });

      for (const antigo of ['Dia', 'Semana', 'Mês', 'Gráfico', 'Tabela']) {
        expect(
          screen.queryByRole('radio', { name: antigo }),
        ).not.toBeInTheDocument();
      }
      expect(
        screen.queryByRole('heading', { name: /^Total de entradas e saídas/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText(/^Entradas no período/),
      ).not.toBeInTheDocument();
    });

    it('hides the empty months at the start of the range but keeps the ones in the middle (with zeros)', async () => {
      responder({ meses: mesesComDados() });
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });

      const grafico = screen.getByRole('group', {
        name: 'Gráfico: entradas e saídas por mês',
      });
      // 12 months asked, data from 2 months ago on: 3 months, not 12.
      const meses = within(grafico).getAllByRole('img');
      expect(meses).toHaveLength(3);
      expect(meses[0]).toHaveAccessibleName(/entradas 20 UN, saídas 0 UN/);
      expect(meses[1]).toHaveAccessibleName(/entradas 0 UN, saídas 0 UN/);
      expect(meses[2]).toHaveAccessibleName(/entradas 100 UN, saídas 30 UN/);
    });

    it('every month has a tooltip with both values, on hover', async () => {
      responder({ meses: mesesComDados() });
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });
      const grafico = screen.getByRole('group', {
        name: 'Gráfico: entradas e saídas por mês',
      });

      fireEvent.pointerMove(within(grafico).getAllByRole('img')[2]);

      await vi.waitFor(() => {
        const dica = screen
          .getAllByRole('status')
          .find(el => el.className.includes('chart-tooltip'));
        expect(dica).toHaveTextContent('100 UN');
        expect(dica).toHaveTextContent('30 UN');
      });
    });

    it('has a unit selector only when there is more than one unit, and never mixes units on the axis', async () => {
      const user = userEvent.setup();
      responder({
        meses: makeResumo({
          lancamentos: { entradas: 2, saidas: 1 },
          totais: [totais(8, 0, 'MM'), totais(120, 30, 'UN')],
          serie: [
            linhaMes(0, 'ENTRADA', 100),
            linhaMes(0, 'SAIDA', 30),
            linhaMes(0, 'ENTRADA', 8, 'MM'),
          ],
        }),
      });
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });

      // UN has the most items in the stock: it starts there.
      const unidade = screen.getByLabelText('Unidade');
      expect(unidade).toHaveValue('UN');
      const grafico = screen.getByRole('group', {
        name: 'Gráfico: entradas e saídas por mês',
      });
      expect(within(grafico).getByRole('img')).toHaveAccessibleName(
        /entradas 100 UN, saídas 30 UN/,
      );

      await user.selectOptions(unidade, 'MM');

      expect(
        await screen.findByRole('heading', {
          name: /quantidade \(MM\)/,
        }),
      ).toBeInTheDocument();
      expect(within(grafico).getByRole('img')).toHaveAccessibleName(
        /entradas 8 MM, saídas 0 MM/,
      );
    });

    it('with a single unit there is no unit selector', async () => {
      responder({ meses: mesesComDados() });
      renderPagina();
      await screen.findByRole('heading', { name: TITULO_GRAFICO });

      expect(screen.queryByLabelText('Unidade')).not.toBeInTheDocument();
    });
  });

  describe('Onde acontecem', () => {
    const POR_LOCALIZACAO = [
      linhaGrupo(null, 'Sem localização', 'ENTRADA', 220),
      linhaGrupo(null, 'Sem localização', 'SAIDA', 42),
      linhaGrupo('Oficina', 'Oficina', 'ENTRADA', 62),
      linhaGrupo('Oficina', 'Oficina', 'SAIDA', 54),
      linhaGrupo('Laboratório', 'Laboratório', 'ENTRADA', 42),
      linhaGrupo('Laboratório', 'Laboratório', 'SAIDA', 14),
    ];

    const abrir = async (porGrupo = POR_LOCALIZACAO) => {
      responder({ meses: mesesComDados(), porGrupo });
      renderPagina();
      return screen.findByRole('list', {
        name: 'Entradas e saídas por grupo',
      });
    };

    it('starts by localização and lists each place with its entradas and saídas', async () => {
      const lista = await abrir();

      expect(resumo.mock.calls[0][0].grupo).toBe('LOCALIZACAO');
      expect(screen.getByRole('radio', { name: 'Localização' })).toBeChecked();
      const itens = within(lista).getAllByRole('listitem');
      expect(itens).toHaveLength(3);
      expect(itens[0]).toHaveTextContent('Sem localização');
      expect(itens[0]).toHaveTextContent('220 entradas · 42 saídas');
      expect(itens[1]).toHaveTextContent('Oficina');
      expect(itens[1]).toHaveTextContent('62 entradas · 54 saídas');
      expect(itens[2]).toHaveTextContent('42 entradas · 14 saídas');
    });

    it('warns in amber what share of the entradas has no localização', async () => {
      await abrir();

      // 220 of 324 UN (220 + 62 + 42).
      expect(
        screen.getByText(
          /68% das entradas \(220 de 324 UN\) estão sem localização\./,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Preencher a localização na entrada/),
      ).toBeInTheDocument();
    });

    it('has no warning when every entrada has a localização', async () => {
      await abrir([
        linhaGrupo('Oficina', 'Oficina', 'ENTRADA', 62),
        linhaGrupo('Oficina', 'Oficina', 'SAIDA', 54),
      ]);

      expect(
        screen.queryByText(/estão sem localização/),
      ).not.toBeInTheDocument();
    });

    it('"Projeto" asks the API to group by projeto and warns about the entradas with no projeto', async () => {
      const user = userEvent.setup();
      await abrir([
        linhaGrupo('p1', 'INOV067 — Linha 2', 'ENTRADA', 75),
        linhaGrupo('p1', 'INOV067 — Linha 2', 'SAIDA', 10),
        linhaGrupo(null, 'Sem projeto', 'ENTRADA', 25),
      ]);

      await user.click(screen.getByRole('radio', { name: 'Projeto' }));

      await vi.waitFor(() =>
        expect(
          resumo.mock.calls
            .map(([params]) => params)
            .filter(params => params.agrupar === 'MES')
            .at(-1)?.grupo,
        ).toBe('PROJETO'),
      );
      const lista = await screen.findByRole('list', {
        name: 'Entradas e saídas por grupo',
      });
      expect(within(lista).getByText('INOV067 — Linha 2')).toBeInTheDocument();
      expect(within(lista).getByText('Sem projeto')).toBeInTheDocument();
      expect(
        await screen.findByText(
          /25% das entradas \(25 de 100 UN\) estão sem projeto\./,
        ),
      ).toBeInTheDocument();
    });

    it('shows an empty state when there is nothing to separate', async () => {
      responder({ meses: mesesComDados(), porGrupo: [] });
      renderPagina();

      expect(
        await screen.findByText('Sem dados neste agrupamento'),
      ).toBeInTheDocument();
    });
  });

  describe('Histórico por dia', () => {
    /** The cells of the row of a date in the table of the dates. */
    const celulasDa = (data: string) => {
      const tabela = screen.getByRole('table', {
        name: 'Datas com movimentações',
      });
      const linha = within(tabela)
        .getAllByRole('row')
        .find(l => within(l).queryByText(data)) as HTMLElement;
      return within(linha)
        .getAllByRole('cell')
        .map(celula => celula.textContent);
    };

    const esperarDatas = () =>
      screen.findByRole('table', { name: 'Datas com movimentações' });

    it('is always there, full width, with the by-day query and the real dates (most recent first)', async () => {
      renderPagina();
      const tabela = await esperarDatas();

      expect(
        screen.getByRole('heading', { name: /^Histórico por dia/ }),
      ).toBeInTheDocument();
      const datas = within(tabela)
        .getAllByRole('row')
        .slice(1)
        .map(linha => within(linha).queryAllByRole('cell')[0]?.textContent)
        .filter(texto => /^\d{2}\/\d{2}\/\d{4}$/.test(texto ?? ''));
      expect(datas).toEqual(['13/10/2026', '12/10/2026']);
      expect(
        resumo.mock.calls
          .map(([params]) => params)
          .filter(params => params.agrupar === 'DIA')
          .at(-1),
      ).toMatchObject({ agrupar: 'DIA', grupo: 'GERAL' });
    });

    it('has the columns Data, Lançamentos, Entradas and Saídas, each quantity under its own unit', async () => {
      renderPagina();
      const tabela = await esperarDatas();

      for (const cabecalho of ['Data', 'Lançamentos', 'Entradas', 'Saídas']) {
        expect(
          within(tabela).getByRole('columnheader', { name: cabecalho }),
        ).toBeInTheDocument();
      }
      // 13/10: 3 lançamentos, an entrada of 8 MM and a saída of 40 UN.
      expect(celulasDa('13/10/2026')).toEqual([
        '13/10/2026',
        '3',
        '8 MM',
        '40 UN',
      ]);
      expect(celulasDa('12/10/2026')).toEqual([
        '12/10/2026',
        '2',
        '150 UN',
        '0 UN',
      ]);
    });

    it('lists a date that only has a unit other than UN', async () => {
      resumo.mockImplementation(async params =>
        params?.agrupar === 'DIA'
          ? makeResumo({
              lancamentos: { entradas: 1, saidas: 0 },
              totais: [totais(8, 0, 'MM')],
              serie: [
                {
                  periodo: '2026-10-11',
                  unidade: 'MM',
                  tipo: 'ENTRADA',
                  lancamentos: 1,
                  quantidade: 8,
                  volume: 0,
                },
              ],
            })
          : makeResumoComDados(),
      );
      renderPagina();
      await esperarDatas();

      expect(celulasDa('11/10/2026')).toEqual([
        '11/10/2026',
        '1',
        '8 MM',
        '0 MM',
      ]);
    });

    it('opens the most recent day by itself, with its items', async () => {
      listar.mockResolvedValue(
        paginaDeMovimentos([
          makeMovimentacao({
            id: 1,
            tipo: 'ENTRADA',
            quantidade: 4,
            responsavel: 'Ana Souza',
            projeto: { id: 1, codigo: 'INOV067', nome: 'Linha 2' },
            item: {
              id: 1,
              codigo: 'RES-10K',
              descricao: 'Resistor 10k',
              unidade: 'CX',
              localizacao: 'Gaveta 3',
              valorUnitario: 12.5,
            },
          }),
          makeMovimentacao({ id: 2, tipo: 'SAIDA', quantidade: 2 }),
        ]),
      );
      renderPagina();

      const detalhe = await screen.findByRole('table', {
        name: 'Itens movimentados em 13/10/2026',
      });
      for (const cabecalho of [
        'Item',
        'Tipo',
        'Quantidade',
        'Responsável',
        'Projeto',
        'Localização',
      ]) {
        expect(
          within(detalhe).getByRole('columnheader', { name: cabecalho }),
        ).toBeInTheDocument();
      }
      await within(detalhe).findAllByText('RES-10K');
      const [, entrada, saida] = within(detalhe).getAllByRole('row');
      expect(within(entrada).getByText('RES-10K')).toBeInTheDocument();
      expect(within(entrada).getByText('Entrada')).toBeInTheDocument();
      expect(within(entrada).getByText('4 CX')).toBeInTheDocument();
      expect(within(entrada).getByText('Ana Souza')).toBeInTheDocument();
      expect(
        within(entrada).getByText('INOV067 — Linha 2'),
      ).toBeInTheDocument();
      expect(within(entrada).getByText('Gaveta 3')).toBeInTheDocument();
      expect(within(saida).getByText('Saída')).toBeInTheDocument();
      // The other day stays closed.
      expect(
        screen.queryByRole('table', {
          name: 'Itens movimentados em 12/10/2026',
        }),
      ).not.toBeInTheDocument();
      expect(listar.mock.calls.at(-1)?.[0]).toMatchObject({
        de: '2026-10-13',
        ate: '2026-10-13',
      });
      expect(listar.mock.calls.at(-1)?.[0].fusoHorario).toBeTruthy();
    });

    it('"Valor" is hidden by default and comes back when the user shows it (the choice is remembered)', async () => {
      window.localStorage.setItem('estoque.colunas.movimentos-do-dia', '[]');
      listar.mockResolvedValue(
        paginaDeMovimentos([makeMovimentacao({ id: 1, valor: 50 })]),
      );
      renderPagina();

      const detalhe = await screen.findByRole('table', {
        name: 'Itens movimentados em 13/10/2026',
      });
      expect(
        within(detalhe).getByRole('columnheader', { name: 'Valor' }),
      ).toBeInTheDocument();
      expect(await within(detalhe).findByText('R$ 50,00')).toBeInTheDocument();
    });

    it('with nothing chosen yet, the detail has no "Valor" column', async () => {
      renderPagina();

      const detalhe = await screen.findByRole('table', {
        name: 'Itens movimentados em 13/10/2026',
      });
      expect(
        within(detalhe).queryByRole('columnheader', { name: 'Valor' }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /^Colunas/ }),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole('button', { name: /^Exportar/ }).length,
      ).toBeGreaterThan(0);
    });

    it('the detail is sorted by the server when a header is clicked', async () => {
      const user = userEvent.setup();
      renderPagina();
      const detalhe = await screen.findByRole('table', {
        name: 'Itens movimentados em 13/10/2026',
      });

      await user.click(
        within(
          within(detalhe).getByRole('columnheader', { name: 'Item' }),
        ).getByRole('button'),
      );

      await vi.waitFor(() =>
        expect(listar.mock.calls.at(-1)?.[0]).toMatchObject({
          ordenarPor: 'item',
          direcao: 'asc',
        }),
      );
    });

    it('clicking the open day closes it, clicking another opens that one under its own row', async () => {
      const user = userEvent.setup();
      renderPagina();
      await screen.findByRole('table', {
        name: 'Itens movimentados em 13/10/2026',
      });

      await user.click(screen.getByText('13/10/2026', { selector: 'span' }));
      expect(
        screen.queryByRole('table', {
          name: 'Itens movimentados em 13/10/2026',
        }),
      ).not.toBeInTheDocument();

      await user.click(screen.getByText('12/10/2026'));
      const detalhe = await screen.findByRole('table', {
        name: 'Itens movimentados em 12/10/2026',
      });
      const linha12 = screen.getByText('12/10/2026').closest('tr') as Element;
      expect(linha12.nextElementSibling?.contains(detalhe)).toBe(true);
    });

    it('the dates can be sorted by a column', async () => {
      const user = userEvent.setup();
      renderPagina();
      const tabela = await esperarDatas();

      await user.click(
        within(
          within(tabela).getByRole('columnheader', { name: 'Entradas' }),
        ).getByRole('button'),
      );

      // 8 MM (13/10) is smaller than 150 UN (12/10): ascending puts 13/10 first.
      const datas = within(tabela)
        .getAllByRole('row')
        .map(linha => within(linha).queryAllByRole('cell')[0]?.textContent)
        .filter(texto => /^\d{2}\/\d{2}\/\d{4}$/.test(texto ?? ''));
      expect(datas).toEqual(['13/10/2026', '12/10/2026']);
    });

    it('"Data única" asks for that day only and opens its items; De and Até step aside', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarDatas();

      await user.type(screen.getByLabelText('Data única'), '2026-10-12');

      await vi.waitFor(() =>
        expect(
          resumo.mock.calls
            .map(([params]) => params)
            .filter(params => params.agrupar === 'DIA')
            .at(-1),
        ).toMatchObject({ de: '2026-10-12', ate: '2026-10-12' }),
      );
      expect(
        await screen.findByRole('table', {
          name: 'Itens movimentados em 12/10/2026',
        }),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('De')).toBeDisabled();
      expect(screen.getByLabelText('Até')).toBeDisabled();
    });

    it('"De" and "Até" send the start and the end to the API', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarDatas();

      await user.type(screen.getByLabelText('De'), '2026-10-01');
      await user.type(screen.getByLabelText('Até'), '2026-10-20');

      await vi.waitFor(() =>
        expect(
          resumo.mock.calls
            .map(([params]) => params)
            .filter(params => params.agrupar === 'DIA')
            .at(-1),
        ).toMatchObject({ de: '2026-10-01', ate: '2026-10-20' }),
      );
    });

    it('refuses a start date after the end date and says so, without asking the API for that range', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarDatas();

      await user.type(screen.getByLabelText('Até'), '2026-10-01');
      await user.type(screen.getByLabelText('De'), '2026-10-20');

      expect(
        await screen.findByText(/A data inicial é depois da data final/),
      ).toBeInTheDocument();
      expect(
        resumo.mock.calls.every(
          ([params]) =>
            !(params.de === '2026-10-20' && params.ate === '2026-10-01'),
        ),
      ).toBe(true);
    });

    it('"Limpar datas" brings back the period of the page', async () => {
      const user = userEvent.setup();
      renderPagina();
      await esperarDatas();
      expect(
        screen.getByRole('button', { name: 'Limpar datas' }),
      ).toBeDisabled();
      await user.type(screen.getByLabelText('Data única'), '2026-10-12');

      await user.click(screen.getByRole('button', { name: 'Limpar datas' }));

      expect(screen.getByLabelText('Data única')).toHaveValue('');
      expect(screen.getByLabelText('De')).toBeEnabled();
    });

    it('says so when no date had movements', async () => {
      resumo.mockImplementation(async params =>
        params?.agrupar === 'DIA' ? makeResumo() : makeResumoComDados(),
      );
      renderPagina();

      expect(
        await screen.findByText('Nenhuma data com movimentações'),
      ).toBeInTheDocument();
    });

    it('explains the single date and the units with an info icon', async () => {
      renderPagina();
      await esperarDatas();

      expect(
        screen.getByRole('button', { name: 'Sobre o histórico por dia' }),
      ).toHaveAccessibleDescription(/Data única mostra só esse dia/);
    });
  });
});
