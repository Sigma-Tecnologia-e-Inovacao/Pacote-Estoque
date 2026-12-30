import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeMovimentacao } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemHistorico } from './ItemHistorico';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itemMovimentacoesControllerListarDoItem: vi.fn(),
    itemEnderecosControllerListarDoItem: vi.fn(),
  },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn(), localizacoesControllerArvore: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const local = (id: number, nome: string, caminho: string) => ({
  id,
  nome,
  ativo: true,
  usos: { itens: 0, movimentacoes: 0 },
  codigo: `END-${id}`,
  descricao: null,
  sistema: false,
  paiId: null,
  tipoId: null,
  tipoNome: null,
  caminho,
  temFilhosAtivos: false,
});

describe('Histórico do item: endereço e transferência', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [] });
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([
      local(2, 'Gaveta 1', 'Estante > Gaveta 1'),
      local(3, 'Gaveta 2', 'Estante > Gaveta 2'),
    ]);
    // A árvore com inativos (o histórico precisa dos caminhos dos locais que foram desativados depois).
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue({
      itens: [
        { ...local(1, 'Estante', 'Estante'), filhos: [
          { ...local(2, 'Gaveta 1', 'Estante > Gaveta 1'), paiId: 1, filhos: [] },
          { ...local(3, 'Gaveta 2', 'Estante > Gaveta 2'), paiId: 1, filhos: [] },
        ] },
        { ...local(4, 'Armário velho', 'Armário velho'), ativo: false, filhos: [] },
      ],
    });
    api.itensApi.itemMovimentacoesControllerListarDoItem.mockResolvedValue({
      items: [
        makeMovimentacao({ id: 3, tipo: 'TRANSFERENCIA', motivo: 'TRANSFERENCIA', quantidade: 4, localizacaoId: 2, localizacaoDestinoId: 3 }),
        makeMovimentacao({ id: 2, tipo: 'ENTRADA', motivo: 'COMPRA', quantidade: 5, localizacaoId: 2 }),
        makeMovimentacao({ id: 1, tipo: 'ENTRADA', motivo: 'COMPRA', quantidade: 1, localizacaoId: null }),
        makeMovimentacao({ id: 4, tipo: 'ENTRADA', motivo: 'COMPRA', quantidade: 2, localizacaoId: 4 }),
      ],
      meta: { page: 1, pageSize: 20, totalItems: 4, totalPages: 1 },
    });
    renderWithProviders(
      <Routes>
        <Route path="/itens/:id/historico" element={<ItemHistorico />} />
      </Routes>,
      { route: '/itens/1/historico' },
    );
  });

  it('a célula do endereço é só um botão "ver"; passar o mouse mostra o caminho, e a transferência mostra de onde para onde', async () => {
    const user = userEvent.setup();
    const tabela = await screen.findByRole('table');
    const botoes = await within(tabela).findAllByRole('button', { name: 'Ver o endereço completo' });
    // Os lançamentos de antes do endereçamento (sem endereço) não têm botão: ficam com o traço.
    expect(botoes).toHaveLength(3);
    expect(within(tabela).queryByText('Estante > Gaveta 1')).not.toBeInTheDocument();

    await user.hover(botoes[0]);
    expect(await screen.findByText(/Estante > Gaveta 2/)).toBeInTheDocument();
    expect(screen.getByText('De:')).toBeInTheDocument();
    await user.unhover(botoes[0]);
    expect(screen.queryByText(/Estante > Gaveta 2/)).not.toBeInTheDocument();

    await user.hover(botoes[1]);
    expect(await screen.findByText('Estante > Gaveta 1')).toBeInTheDocument();
  });

  it('o lançamento num local que depois foi inativado mostra o caminho dele, não o traço (L-01)', async () => {
    const user = userEvent.setup();
    const tabela = await screen.findByRole('table');
    const botoes = await within(tabela).findAllByRole('button', { name: 'Ver o endereço completo' });
    expect(botoes).toHaveLength(3);

    await user.click(botoes[2]);

    expect(await screen.findByText('Armário velho')).toBeInTheDocument();
  });

  it('clicar (ou tocar) fixa o conteúdo aberto, para quem não tem mouse', async () => {
    const user = userEvent.setup();
    const tabela = await screen.findByRole('table');
    const botoes = await within(tabela).findAllByRole('button', { name: 'Ver o endereço completo' });

    await user.click(botoes[1]);
    await user.unhover(botoes[1]);

    expect(screen.getByText('Estante > Gaveta 1')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Estante > Gaveta 1')).not.toBeInTheDocument();
  });

  it('a transferência mostra a quantidade sem sinal e com o tipo "Transferência"', async () => {
    const tabela = await screen.findByRole('table');

    expect(await within(tabela).findByText('⇄ Transferência')).toBeInTheDocument();
    expect(within(tabela).getByText('4')).toBeInTheDocument();
    expect(within(tabela).getByText('+5')).toBeInTheDocument();
  });
});
