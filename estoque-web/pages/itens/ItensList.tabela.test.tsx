import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusItem } from '../../api/generated';
import { makeItem, makeResumo } from '../../test/fixtures';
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

const baixar = vi.hoisted(() => vi.fn());
vi.mock('../../lib/exportar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/exportar')>()),
  baixarArquivo: baixar,
}));

const listar = api.itensApi.itensControllerList;

function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="local">{`${pathname}${search}`}</output>;
}
const local = () => screen.getByLabelText('local').textContent;
const ultima = () => listar.mock.calls.at(-1)?.[0];

const ITENS = [
  makeItem({
    id: 1,
    codigo: 'RES-10K',
    descricao: 'Resistor 10k',
    quantidade: 130,
    unidade: 'UN',
    estoqueMinimo: 200,
    abaixoDoMinimo: true,
    valorUnitario: 0.5,
    valorTotal: 65,
    np: 'NP-1',
  }),
  makeItem({
    id: 2,
    codigo: 'CAP-100N',
    descricao: 'Capacitor 100nF',
    quantidade: 20,
    unidade: 'MM',
    valorUnitario: 12.5,
    valorTotal: 250,
    status: StatusItem.EmUso,
  }),
];

const resposta = (
  items = ITENS,
  meta: Partial<{ page: number; totalPages: number }> = {},
) => ({
  items,
  meta: {
    page: meta.page ?? 1,
    pageSize: 20,
    totalItems: items.length,
    totalPages: meta.totalPages ?? 1,
  },
});

const renderLista = (route = '/itens') =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/itens" element={<ItensList />} />
      </Routes>
      <Where />
    </>,
    { route },
  );

const cabecalho = (nome: string) =>
  screen.getByRole('columnheader', { name: nome });
const clicarCabecalho = (
  user: ReturnType<typeof userEvent.setup>,
  nome: string,
) => user.click(within(cabecalho(nome)).getByRole('button'));

/** The text of a Blob (jsdom has no Blob#text in every version). */
const textoDe = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsText(blob);
  });

describe('Lista de itens: ordenação, colunas e exportação', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.movimentacoesApi.movimentacoesControllerResumo.mockResolvedValue(
      makeResumo(),
    );
    listar.mockResolvedValue(resposta());
  });

  describe('ordenação por coluna (no servidor)', () => {
    it('starts without a sort, and the sortable headers are buttons with aria-sort', async () => {
      renderLista();
      await screen.findByText('RES-10K');

      expect(ultima().ordenarPor).toBeUndefined();
      expect(cabecalho('Código')).toHaveAttribute('aria-sort', 'none');
      expect(cabecalho('Saldo')).toHaveAttribute('aria-sort', 'none');
      // The image is not sortable, and there is no "Ações" column any more.
      expect(
        within(cabecalho('Imagem')).queryByRole('button'),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('columnheader', { name: 'Ações' }),
      ).not.toBeInTheDocument();
    });

    it('clicking a header cycles ascending, descending and none, in the URL and in the API call', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      await clicarCabecalho(user, 'Saldo');
      await waitFor(() =>
        expect(ultima()).toMatchObject({
          ordenarPor: 'quantidade',
          direcao: 'asc',
        }),
      );
      expect(local()).toBe('/itens?ordem=quantidade');
      expect(cabecalho('Saldo')).toHaveAttribute('aria-sort', 'ascending');

      await clicarCabecalho(user, 'Saldo');
      await waitFor(() => expect(ultima().direcao).toBe('desc'));
      expect(local()).toBe('/itens?ordem=quantidade&dir=desc');
      expect(cabecalho('Saldo')).toHaveAttribute('aria-sort', 'descending');

      await clicarCabecalho(user, 'Saldo');
      await waitFor(() => expect(ultima().ordenarPor).toBeUndefined());
      expect(local()).toBe('/itens');
      expect(cabecalho('Saldo')).toHaveAttribute('aria-sort', 'none');
    });

    it.each([
      ['Código', 'codigo'],
      ['Descrição', 'descricao'],
      ['Categoria', 'categoria'],
      ['Localização', 'localizacao'],
      ['Mínimo', 'estoqueMinimo'],
      ['Valor unitário', 'valorUnitario'],
      ['Valor total', 'valorTotal'],
      ['Status', 'status'],
    ])('the "%s" header asks the server to sort by %s', async (nome, chave) => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      await clicarCabecalho(user, nome);

      await waitFor(() => expect(ultima().ordenarPor).toBe(chave));
    });

    it('reads the sort from the URL (shareable, and Back works)', async () => {
      renderLista('/itens?ordem=valorTotal&dir=desc');
      await screen.findByText('RES-10K');

      expect(ultima()).toMatchObject({
        ordenarPor: 'valorTotal',
        direcao: 'desc',
      });
      expect(cabecalho('Valor total')).toHaveAttribute(
        'aria-sort',
        'descending',
      );
    });

    it('ignores a column in the URL that the table cannot sort', async () => {
      renderLista('/itens?ordem=senha&dir=desc');
      await screen.findByText('RES-10K');

      expect(ultima().ordenarPor).toBeUndefined();
    });

    it('works together with the filters: the sort goes along with them, and filters keep the sort', async () => {
      const user = userEvent.setup();
      renderLista('/itens?busca=res&status=DISPONIVEL&nf=123');
      await screen.findByText('RES-10K');

      await clicarCabecalho(user, 'Código');

      await waitFor(() =>
        expect(ultima()).toMatchObject({
          busca: 'res',
          status: 'DISPONIVEL',
          notaFiscal: '123',
          ordenarPor: 'codigo',
          direcao: 'asc',
        }),
      );
      expect(local()).toContain('busca=res');
      expect(local()).toContain('ordem=codigo');

      await user.click(screen.getByRole('radio', { name: 'Em uso' }));
      await waitFor(() => expect(ultima().status).toBe('EM_USO'));
      expect(ultima()).toMatchObject({ ordenarPor: 'codigo', direcao: 'asc' });
    });

    it('works together with the pagination: changing the sort goes back to page 1, and the page keeps the sort', async () => {
      const user = userEvent.setup();
      listar.mockImplementation(async ({ page }) =>
        resposta(ITENS, { page, totalPages: 3 }),
      );
      renderLista('/itens?ordem=codigo&page=2');
      await screen.findByText('RES-10K');
      expect(ultima()).toMatchObject({ page: 2, ordenarPor: 'codigo' });

      await user.click(screen.getByRole('button', { name: /Próxim/ }));
      await waitFor(() =>
        expect(ultima()).toMatchObject({ page: 3, ordenarPor: 'codigo' }),
      );

      await clicarCabecalho(user, 'Saldo');
      await waitFor(() =>
        expect(ultima()).toMatchObject({
          page: 1,
          ordenarPor: 'quantidade',
        }),
      );
      expect(local()).not.toContain('page=');
    });
  });

  describe('rolagem da tabela', () => {
    it('Status scrolls with the other columns: nothing is sticky on the right', async () => {
      const { container } = renderLista();
      await screen.findByText('RES-10K');

      expect(container.querySelector('.brds-dt')).not.toHaveClass(
        'brds-dt--sticky-end',
      );
      expect(container.querySelector('.brds-dt__cell--sticky-end')).toBeNull();
      expect(cabecalho('Status').style.right).toBe('');
      expect(cabecalho('Status').style.width).toBe('');
    });

    it('header and rows have the same number of columns', async () => {
      renderLista();
      await screen.findByText('RES-10K');

      const linha = screen.getByText('RES-10K').closest('tr') as HTMLElement;
      expect(within(linha).getAllByRole('cell')).toHaveLength(
        screen.getAllByRole('columnheader').length,
      );
    });
  });

  describe('escolha das colunas visíveis', () => {
    const abrirColunas = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByRole('button', { name: /^Colunas/ }));
      return screen.findByRole('dialog', {
        name: 'Escolher as colunas visíveis',
      });
    };

    it('lists every column except Código, Descrição and Status (they can never be hidden)', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      const dialogo = await abrirColunas(user);

      const nomes = within(dialogo)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent);
      expect(nomes).toEqual([
        'Imagem',
        'NF-e',
        'Categoria',
        'Localização',
        'Saldo',
        'Mínimo',
        'Valor unitário',
        'Valor total',
      ]);
      expect(
        within(dialogo).queryByRole('checkbox', { name: 'Status' }),
      ).not.toBeInTheDocument();
      within(dialogo)
        .getAllByRole('checkbox')
        .forEach((c) => expect(c).toBeChecked());
    });

    it('hides and shows a column, keeping Status', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');
      const dialogo = await abrirColunas(user);

      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Categoria' }),
      );
      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Valor unitário' }),
      );

      expect(
        screen.queryByRole('columnheader', { name: 'Categoria' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('columnheader', { name: 'Valor unitário' }),
      ).not.toBeInTheDocument();
      expect(cabecalho('Status')).toBeInTheDocument();
      expect(cabecalho('Código')).toBeInTheDocument();

      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Categoria' }),
      );
      expect(cabecalho('Categoria')).toBeInTheDocument();
    });

    it('header and rows stay aligned: the cells of a hidden column go too', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');
      const antes = within(
        screen.getByText('RES-10K').closest('tr') as HTMLElement,
      ).getAllByRole('cell').length;
      const dialogo = await abrirColunas(user);

      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Localização' }),
      );

      const linha = screen.getByText('RES-10K').closest('tr') as HTMLElement;
      expect(within(linha).getAllByRole('cell')).toHaveLength(antes - 1);
      expect(screen.getAllByRole('columnheader')).toHaveLength(antes - 1);
    });

    it('remembers the choice in this browser (localStorage)', async () => {
      const user = userEvent.setup();
      const primeira = renderLista();
      await screen.findByText('RES-10K');
      const dialogo = await abrirColunas(user);
      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Mínimo' }),
      );
      expect(
        JSON.parse(window.localStorage.getItem('estoque.colunas.itens')!),
      ).toEqual(['estoqueMinimo']);
      primeira.unmount();

      renderLista();
      await screen.findByText('RES-10K');

      expect(
        screen.queryByRole('columnheader', { name: 'Mínimo' }),
      ).not.toBeInTheDocument();
    });

    it('works with a blocked storage (the choice just does not last)', async () => {
      const user = userEvent.setup();
      const setItem = vi
        .spyOn(Storage.prototype, 'setItem')
        .mockImplementation(() => {
          throw new Error('blocked');
        });
      renderLista();
      await screen.findByText('RES-10K');
      const dialogo = await abrirColunas(user);

      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Mínimo' }),
      );

      expect(
        screen.queryByRole('columnheader', { name: 'Mínimo' }),
      ).not.toBeInTheDocument();
      setItem.mockRestore();
    });
  });

  describe('exportar', () => {
    const exportar = async (
      user: ReturnType<typeof userEvent.setup>,
      formato: 'CSV (.csv)' | 'Excel (.xlsx)',
    ) => {
      await user.click(screen.getByRole('button', { name: /Exportar/ }));
      await user.click(
        await screen.findByRole('menuitem', {
          name: new RegExp(formato.replace(/[().]/g, '\\$&')),
        }),
      );
    };

    it('offers CSV and Excel', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      await user.click(screen.getByRole('button', { name: /Exportar/ }));

      expect(
        await screen.findByRole('menuitem', { name: /CSV \(\.csv\)/ }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('menuitem', { name: /Excel \(\.xlsx\)/ }),
      ).toBeInTheDocument();
    });

    it('exports a CSV with BOM, ";" and the visible columns, as the table shows them', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      await exportar(user, 'CSV (.csv)');

      await waitFor(() => expect(baixar).toHaveBeenCalledTimes(1));
      const [blob, nome] = baixar.mock.calls[0];
      expect(nome).toMatch(/^itens-\d{4}-\d{2}-\d{2}\.csv$/);
      const csv = await textoDe(blob);
      const [cabecalhoCsv, primeira, segunda] = csv
        .replace('﻿', '')
        .split('\r\n');
      // The reader decodes the BOM away: check the raw bytes (EF BB BF).
      const bytes = new Uint8Array(
        await new Promise<ArrayBuffer>((resolve) => {
          const leitor = new FileReader();
          leitor.onload = () => resolve(leitor.result as ArrayBuffer);
          leitor.readAsArrayBuffer(blob);
        }),
      );
      expect(Array.from(bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      expect(cabecalhoCsv).toBe(
        'Código;Descrição;NP;NF-e;Categoria;Localização;Saldo;Unidade;Volume;Estoque mínimo;Valor unitário (R$);Valor total (R$);Status;Abaixo do mínimo',
      );
      expect(primeira).toBe(
        'RES-10K;Resistor 10k;NP-1;;Eletrônica;;130;UN;1;200;0,50;65,00;Disponível;Sim',
      );
      expect(segunda).toBe(
        'CAP-100N;Capacitor 100nF;;;Eletrônica;;20;MM;1;;12,50;250,00;Em uso;Não',
      );
    });

    it('respects the hidden columns', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');
      await user.click(screen.getByRole('button', { name: /^Colunas/ }));
      const dialogo = await screen.findByRole('dialog', {
        name: 'Escolher as colunas visíveis',
      });
      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Categoria' }),
      );
      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Valor unitário' }),
      );
      await user.click(
        within(dialogo).getByRole('checkbox', { name: 'Valor total' }),
      );
      await user.keyboard('{Escape}');

      await exportar(user, 'CSV (.csv)');

      await waitFor(() => expect(baixar).toHaveBeenCalled());
      const csv = await textoDe(baixar.mock.calls[0][0]);
      const cabecalhoCsv = csv.replace('﻿', '').split('\r\n')[0];
      expect(cabecalhoCsv).not.toContain('Categoria');
      expect(cabecalhoCsv).not.toContain('Valor');
      expect(cabecalhoCsv).toContain('Status');
      expect(cabecalhoCsv).toContain('Código');
    });

    it('exports with the filters and the sort on screen, reading every page', async () => {
      const user = userEvent.setup();
      const todos = Array.from({ length: 130 }, (_, i) =>
        makeItem({ id: i, codigo: `C-${i}`, quantidade: i }),
      );
      listar.mockImplementation(async ({ page = 1, pageSize = 20 }) => ({
        items: todos.slice((page - 1) * pageSize, page * pageSize),
        meta: {
          page,
          pageSize,
          totalItems: todos.length,
          totalPages: Math.ceil(todos.length / pageSize),
        },
      }));
      renderLista(
        '/itens?busca=c&status=DISPONIVEL&nf=77&ordem=quantidade&dir=desc',
      );
      await screen.findByText('C-0');
      listar.mockClear();

      await exportar(user, 'CSV (.csv)');

      await waitFor(() => expect(baixar).toHaveBeenCalledTimes(1));
      // 130 rows at 100 per page: two calls, each carrying the filters and the sort.
      expect(listar).toHaveBeenCalledTimes(2);
      for (const [params] of listar.mock.calls) {
        expect(params).toMatchObject({
          pageSize: 100,
          busca: 'c',
          status: 'DISPONIVEL',
          notaFiscal: '77',
          ordenarPor: 'quantidade',
          direcao: 'desc',
        });
      }
      expect(listar.mock.calls.map(([p]) => p.page)).toEqual([1, 2]);
      const csv = await textoDe(baixar.mock.calls[0][0]);
      expect(csv.trim().split('\r\n')).toHaveLength(131); // header + 130
    });

    it('exports an Excel file (a ZIP), named .xlsx', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      await exportar(user, 'Excel (.xlsx)');

      await waitFor(() => expect(baixar).toHaveBeenCalledTimes(1));
      const [blob, nome] = baixar.mock.calls[0];
      expect(nome).toMatch(/\.xlsx$/);
      expect(blob.type).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      const bytes = new Uint8Array(
        await new Promise<ArrayBuffer>((resolve) => {
          const leitor = new FileReader();
          leitor.onload = () => resolve(leitor.result as ArrayBuffer);
          leitor.readAsArrayBuffer(blob);
        }),
      );
      expect(Array.from(bytes.subarray(0, 4))).toEqual([
        0x50, 0x4b, 0x03, 0x04,
      ]);
    });

    it('confirms the export with a message', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');

      await exportar(user, 'CSV (.csv)');

      expect(
        await screen.findByText(/exportado \(2 linhas\)/),
      ).toBeInTheDocument();
    });

    it('says so instead of writing an empty file when there is nothing to export', async () => {
      const user = userEvent.setup();
      listar.mockResolvedValue(resposta([]));
      renderLista();
      await screen.findByText('Nenhum item cadastrado');

      // With no rows the button is disabled.
      expect(screen.getByRole('button', { name: /Exportar/ })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: /Exportar/ }));
      expect(baixar).not.toHaveBeenCalled();
    });

    it('shows an error message when reading the rows fails', async () => {
      const user = userEvent.setup();
      renderLista();
      await screen.findByText('RES-10K');
      listar.mockRejectedValue(new TypeError('failed to fetch'));

      await exportar(user, 'CSV (.csv)');

      expect(
        await screen.findByText(/Não foi possível exportar/),
      ).toBeInTheDocument();
      expect(baixar).not.toHaveBeenCalled();
    });
  });
});
