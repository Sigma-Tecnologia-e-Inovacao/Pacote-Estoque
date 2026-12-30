import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeLogado, makeResumo } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItensList } from './ItensList';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerList: vi.fn(),
    itensControllerFornecedores: vi.fn(),
  },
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

const nota = (
  id: number,
  numero: string,
  cnpj: string,
  nome: string,
  dia: string,
) => ({
  id,
  numero,
  serie: '1',
  chave: '35260912345678000195550010001234561123456785',
  emitenteCnpj: cnpj,
  emitenteNome: nome,
  vinculadaEm: new Date(`${dia}T12:00:00`),
});

const CNPJ_A = '12345678000195';
const CNPJ_B = '98765432000110';

const renderLista = (route = '/itens') =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/itens" element={<ItensList />} />
      </Routes>
      <Where />
    </>,
    { route, usuario: makeLogado() },
  );

const local = () => screen.getByLabelText('local').textContent;
const ultimaConsulta = () =>
  api.itensApi.itensControllerList.mock.calls.at(-1)?.[0];

describe('Lista de itens: NF-e do item e filtro por fornecedor', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.movimentacoesApi.movimentacoesControllerResumo.mockResolvedValue(
      makeResumo(),
    );
    api.itensApi.itensControllerFornecedores.mockResolvedValue([
      { cnpj: CNPJ_B, nome: 'COMPONENTES SUL LTDA' },
      { cnpj: CNPJ_A, nome: 'ELETRONICOS LTDA' },
    ]);
    api.itensApi.itensControllerList.mockResolvedValue(
      page([
        makeItem({
          id: 1,
          codigo: 'ANT-WIFI',
          descricao: 'Antena',
          notasFiscais: [
            nota(1, '123456', CNPJ_A, 'ELETRONICOS LTDA', '2026-09-14'),
            nota(2, '124377', CNPJ_A, 'ELETRONICOS LTDA', '2026-11-12'),
            nota(3, '46210', CNPJ_B, 'COMPONENTES SUL LTDA', '2026-10-21'),
          ],
        }),
        makeItem({ id: 2, codigo: 'BOT-SEL', descricao: 'Botão seletor' }),
      ]),
    );
  });

  it('puts the NF-e column between Descrição and Categoria', async () => {
    renderLista();
    await screen.findByText('ANT-WIFI');

    const cabecalhos = screen
      .getAllByRole('columnheader')
      .map((c) => c.textContent);
    const i = cabecalhos.indexOf('NF-e');
    expect(i).toBeGreaterThan(-1);
    expect(cabecalhos[i - 1]).toBe('Descrição');
    expect(cabecalhos[i + 1]).toBe('Categoria');
  });

  it('shows "ver" for an item with notes and a dash, without a button, for one with none', async () => {
    renderLista();
    const comNota = (await screen.findByText('ANT-WIFI')).closest('tr')!;
    const semNota = screen.getByText('BOT-SEL').closest('tr')!;

    expect(
      within(comNota).getByRole('button', {
        name: 'Ver notas fiscais de ANT-WIFI',
      }),
    ).toBeInTheDocument();
    expect(
      within(semNota).queryByRole('button', { name: /Ver notas fiscais/ }),
    ).toBeNull();
  });

  it('opens a modal with the notes of the item, one block per CNPJ in ascending order, most recent first', async () => {
    const user = userEvent.setup();
    renderLista();
    const linha = (await screen.findByText('ANT-WIFI')).closest('tr')!;

    await user.click(
      within(linha).getByRole('button', {
        name: 'Ver notas fiscais de ANT-WIFI',
      }),
    );

    const modal = screen.getByRole('dialog', {
      name: 'Notas fiscais de ANT-WIFI',
    });
    expect(
      within(modal).getByText('3 notas de 2 fornecedores'),
    ).toBeInTheDocument();
    const cnpjs = within(modal)
      .getAllByRole('button', { name: /^CNPJ / })
      .map((b) => b.textContent);
    expect(cnpjs).toEqual(['12.345.678/0001-95', '98.765.432/0001-10']);
    // Inside the first block: 124377 (12/11) before 123456 (14/09).
    const tabelas = within(modal).getAllByRole('table');
    const numeros = within(tabelas[0])
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getAllByRole('cell')[0].textContent);
    expect(numeros[0]).toContain('124377');
    expect(numeros[1]).toContain('123456');
    expect(within(tabelas[0]).getByText('12/11/2026')).toBeInTheDocument();
  });

  it('shows the name of the emitente when the CNPJ is clicked', async () => {
    const user = userEvent.setup();
    renderLista();
    const linha = (await screen.findByText('ANT-WIFI')).closest('tr')!;
    await user.click(
      within(linha).getByRole('button', {
        name: 'Ver notas fiscais de ANT-WIFI',
      }),
    );
    const modal = screen.getByRole('dialog', {
      name: 'Notas fiscais de ANT-WIFI',
    });
    expect(within(modal).queryByRole('status')).toBeNull();

    await user.click(
      within(modal).getByRole('button', { name: /CNPJ 12\.345\.678/ }),
    );

    expect(within(modal).getByRole('status')).toHaveTextContent(
      'ELETRONICOS LTDA',
    );
  });

  it('filters by the emitente: the person picks the name, the API receives the CNPJ, and the URL keeps it', async () => {
    const user = userEvent.setup();
    renderLista();
    await screen.findByText('ANT-WIFI');

    await user.click(screen.getByRole('combobox', { name: 'Fornecedor' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'COMPONENTES SUL LTDA',
      'ELETRONICOS LTDA',
    ]);
    await user.click(screen.getByRole('option', { name: 'ELETRONICOS LTDA' }));

    await vi.waitFor(() =>
      expect(ultimaConsulta()).toMatchObject({ fornecedorCnpj: CNPJ_A }),
    );
    expect(local()).toContain(`fornecedor=${CNPJ_A}`);
  });

  it('is read from the URL and goes away with "Limpar filtros"', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerList.mockResolvedValue(page([]));
    renderLista(`/itens?fornecedor=${CNPJ_B}`);
    await screen.findByText('Nenhum item encontrado');
    expect(ultimaConsulta()).toMatchObject({ fornecedorCnpj: CNPJ_B });

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    expect(local()).toBe('/itens');
    await vi.waitFor(() =>
      expect(ultimaConsulta().fornecedorCnpj).toBeUndefined(),
    );
  });

  it('ignores a "fornecedor" in the URL that is not 14 digits', async () => {
    renderLista('/itens?fornecedor=abc');
    await screen.findByText('ANT-WIFI');

    expect(ultimaConsulta().fornecedorCnpj).toBeUndefined();
  });
});
