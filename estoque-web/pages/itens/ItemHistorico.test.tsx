import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import { makeItem, makeLogado, makeMovimentacao } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemHistorico } from './ItemHistorico';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const renderDetalhe = (usuario = makeLogado()) =>
  renderWithProviders(
    <Routes>
      <Route path="/itens/:id/historico" element={<ItemHistorico />} />
    </Routes>,
    { route: '/itens/1/historico', usuario },
  );

describe('Histórico do item: NF-e de origem', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
  });

  it('a entrada que veio de uma NF-e importada mostra "NF-e <número>" na coluna de documento', async () => {
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockResolvedValue({
      items: [
        makeMovimentacao({
          tipo: 'ENTRADA',
          motivo: 'COMPRA',
          documento: 'NF-e 199212 série 1',
          notaFiscal: { id: 1, numero: '199212', serie: '1' },
        }),
        makeMovimentacao({
          id: 2,
          tipo: 'ENTRADA',
          motivo: 'COMPRA',
          documento: 'Pedido 7',
        }),
      ],
      meta: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
    });

    renderDetalhe();

    expect(await screen.findByText('NF-e 199212')).toBeInTheDocument();
    expect(screen.getAllByText('NF-e 199212')).toHaveLength(1);
    expect(screen.getByText('Pedido 7')).toBeInTheDocument();
  });
});

describe('Detalhe do item: nota fiscal, imagem e manual', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
  });

  it('shows the nota fiscal, the picture and the manual buttons when they exist', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({
        notaFiscal: '000123',
        temImagem: true,
        imagemNome: 'foto.png',
        imagemAtualizadaEm: new Date('2026-10-01T10:00:00Z'),
        temManual: true,
        manualNome: 'Manual do Resistor.pdf',
        manualTamanho: 2048,
      }),
    );
    renderDetalhe();

    expect(await screen.findByText('000123')).toBeInTheDocument();
    expect(screen.getByAltText('Imagem do item RES-10K')).toHaveAttribute(
      'src',
      expect.stringContaining('/v1/itens/1/imagem?v='),
    );
    expect(
      screen.getByText(/Manual do Resistor\.pdf · 2 KB/),
    ).toBeInTheDocument();
    const abrir = screen.getByRole('link', { name: 'Abrir manual' });
    expect(abrir).toHaveAttribute(
      'href',
      expect.stringMatching(/\/v1\/itens\/1\/manual$/),
    );
    expect(abrir).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Baixar manual' })).toHaveAttribute(
      'href',
      expect.stringContaining('/manual?baixar=true'),
    );
  });

  it('without them: a placeholder for the picture, "—" for the nota and no manual buttons', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
    renderDetalhe();

    expect(
      await screen.findByRole('img', { name: 'Sem imagem' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Abrir manual' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Baixar manual' }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('a Visualizador sees the details but no edit or movement buttons; an Editor does', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
    const { unmount } = renderDetalhe(
      makeLogado({ perfil: Perfil.Visualizador }),
    );
    await screen.findByText('Nota fiscal');
    expect(
      screen.queryByRole('button', { name: 'Editar item' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Lançar saída' }),
    ).not.toBeInTheDocument();
    unmount();

    renderDetalhe(makeLogado({ perfil: Perfil.Editor }));
    expect(
      await screen.findByRole('button', { name: 'Editar item' }),
    ).toBeInTheDocument();
  });
});

describe('Detalhe do item: valor unitário e valor total', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
  });

  it('shows both amounts in reais, the total being the calculated one', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 130, valorUnitario: 12.5, valorTotal: 1625 }),
    );
    renderDetalhe();

    expect(await screen.findByText(/R\$\s12,50/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s1\.625,00/)).toBeInTheDocument();
    expect(screen.getByText('Valor unitário')).toBeInTheDocument();
    expect(screen.getByText('Valor total')).toBeInTheDocument();
  });

  it('shows dashes for an item that never had a unit price', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
    renderDetalhe();

    await screen.findByText('Valor unitário');

    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
  });
});
