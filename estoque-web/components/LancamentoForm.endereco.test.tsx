import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeMovimentacao } from '../test/fixtures';
import { escolherLocal, nomesDaArvore } from '../test/arvore';
import { renderWithProviders } from '../test/render';
import { LancamentoForm } from './LancamentoForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
    itemEnderecosControllerListarDoItem: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: {
    projetosControllerFindAll: vi.fn(),
    projetoItensControllerListar: vi.fn(),
    projetoMovimentacoesControllerSaida: vi.fn(),
    projetoMovimentacoesControllerEntrada: vi.fn(),
  },
  usuariosApi: { usuariosControllerResponsaveis: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerEntrada: vi.fn(),
    movimentacoesControllerSaida: vi.fn(),
  },
}));
vi.mock('../api/client', () => api);

const endereco = (localizacaoId: number, caminho: string, quantidade: number) => ({
  localizacaoId,
  codigo: `END-${localizacaoId}`,
  nome: caminho.split(' > ').at(-1) as string,
  caminho,
  sistema: false,
  quantidade,
  volume: 0,
});

const local = (id: number, nome: string, extra: Record<string, unknown> = {}) => ({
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
  caminho: nome,
  temFilhosAtivos: false,
  ...extra,
});

const renderTela = (rota: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
    </Routes>,
    { route: rota },
  );

describe('Lançamento com endereço', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 12, unidade: 'UN' }),
    );
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([
      local(1, 'Estante', { temFilhosAtivos: true }),
      local(2, 'Gaveta 1', { paiId: 1, caminho: 'Estante > Gaveta 1' }),
      local(3, 'Gaveta 2', { paiId: 1, caminho: 'Estante > Gaveta 2' }),
    ]);
    api.movimentacoesApi.movimentacoesControllerEntrada.mockResolvedValue(
      makeMovimentacao({ tipo: 'ENTRADA' }),
    );
    api.movimentacoesApi.movimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ tipo: 'SAIDA' }),
    );
  });

  describe('saída: de onde o saldo sai', () => {
    it('com saldo em dois endereços exige escolher; recusa antes de enviar e mostra o saldo de cada um', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
        itens: [
          endereco(2, 'Estante > Gaveta 1', 5),
          endereco(3, 'Estante > Gaveta 2', 7),
        ],
      });
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await user.click(await screen.findByRole('combobox', { name: /^Retirar de/ }));
      // A árvore abre já expandida até os endereços com saldo, com a quantidade de cada um ao lado.
      await screen.findByRole('tree');
      expect(nomesDaArvore()).toEqual(['Estante', 'Gaveta 1', 'Gaveta 2']);
      expect(screen.getByText('5 UN')).toBeInTheDocument();
      expect(screen.getByText('7 UN')).toBeInTheDocument();
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));

      await user.type(screen.getByLabelText(/^Quantidade/), '2');
      await user.click(screen.getByRole('button', { name: 'Registrar saída' }));

      expect(
        await screen.findByText('Escolha de qual endereço o saldo sai.'),
      ).toBeInTheDocument();
      expect(api.movimentacoesApi.movimentacoesControllerSaida).not.toHaveBeenCalled();
    });

    it('envia o endereço escolhido', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
        itens: [
          endereco(2, 'Estante > Gaveta 1', 5),
          endereco(3, 'Estante > Gaveta 2', 7),
        ],
      });
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await screen.findByRole('combobox', { name: /^Retirar de/ });
      await escolherLocal(user, /^Retirar de/, ['Estante', 'Gaveta 2']);
      await user.type(screen.getByLabelText(/^Quantidade/), '3');
      await user.click(screen.getByRole('button', { name: 'Registrar saída' }));

      await waitFor(() =>
        expect(api.movimentacoesApi.movimentacoesControllerSaida).toHaveBeenCalled(),
      );
      expect(
        api.movimentacoesApi.movimentacoesControllerSaida.mock.calls[0][0].createSaidaDto,
      ).toMatchObject({ itemId: 1, quantidade: 3, localizacaoId: 3 });
    });

    it('a quantidade não passa do que o endereço escolhido tem, mesmo havendo saldo total', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
        itens: [
          endereco(2, 'Estante > Gaveta 1', 5),
          endereco(3, 'Estante > Gaveta 2', 7),
        ],
      });
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await screen.findByRole('combobox', { name: /^Retirar de/ });
      await escolherLocal(user, /^Retirar de/, ['Estante', 'Gaveta 1']);
      await user.type(screen.getByLabelText(/^Quantidade/), '6');

      expect(
        await screen.findByText('Saldo insuficiente neste endereço: disponível 5 UN.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Registrar saída' })).toBeDisabled();
    });

    it('com um endereço só (ou nenhum) não pergunta, e envia sem endereço', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
        itens: [endereco(2, 'Estante > Gaveta 1', 12)],
      });
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await screen.findByText('RES-10K');
      await waitFor(() =>
        expect(api.itensApi.itemEnderecosControllerListarDoItem).toHaveBeenCalled(),
      );
      expect(screen.queryByRole('combobox', { name: /^Retirar de/ })).not.toBeInTheDocument();

      await user.type(screen.getByLabelText(/^Quantidade/), '2');
      await user.click(screen.getByRole('button', { name: 'Registrar saída' }));

      await waitFor(() =>
        expect(api.movimentacoesApi.movimentacoesControllerSaida).toHaveBeenCalled(),
      );
      expect(
        api.movimentacoesApi.movimentacoesControllerSaida.mock.calls[0][0].createSaidaDto.localizacaoId,
      ).toBeUndefined();
    });
  });

  describe('entrada: onde o saldo entra', () => {
    it('mostra “Guardar em” com a dica do endereço onde entra sem escolher (o de maior saldo)', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
        itens: [
          endereco(2, 'Estante > Gaveta 1', 5),
          endereco(3, 'Estante > Gaveta 2', 7),
        ],
      });
      renderTela('/entrada?itemId=1');

      expect(
        await screen.findByText('Sem escolher, entra em Estante > Gaveta 2.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'Guardar em' })).toBeInTheDocument();
    });

    it('item sem endereço avisa que fica em “Sem endereço”', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [] });
      renderTela('/entrada?itemId=1');

      expect(
        await screen.findByText(/O item ainda não tem endereço: sem escolher, fica em “Sem endereço”\./),
      ).toBeInTheDocument();
    });

    it('envia o endereço escolhido na cascata; sem escolher, envia sem endereço', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [] });
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await vi.waitFor(() => expect(screen.getByRole('combobox', { name: 'Guardar em' })).toBeEnabled());
      await escolherLocal(user, 'Guardar em', ['Estante', 'Gaveta 2']);
      await user.type(screen.getByLabelText(/^Quantidade/), '4');
      await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));

      await waitFor(() =>
        expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalled(),
      );
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada.mock.calls[0][0].createEntradaDto,
      ).toMatchObject({ quantidade: 4, localizacaoId: 3 });

      // O formulário volta limpo: a próxima entrada, sem escolher, não leva o endereço anterior.
      await screen.findByText(/Entrada registrada/);
      await user.type(screen.getByLabelText(/^Quantidade/), '1');
      await user.click(screen.getByRole('button', { name: 'Registrar entrada' }));
      await waitFor(() =>
        expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(2),
      );
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada.mock.calls[1][0].createEntradaDto.localizacaoId,
      ).toBeUndefined();
    });
  });

  describe('estoque do projeto (a tela do projeto)', () => {
    const incorporado = {
      itemId: 1,
      projeto: { id: 5, codigo: 'INOV067', nome: 'Linha 2' },
      quantidadeNoProjeto: 4,
      onConcluir: vi.fn(),
      onCancelar: vi.fn(),
    };
    const dois = {
      itens: [endereco(2, 'Estante > Gaveta 1', 5), endereco(3, 'Estante > Gaveta 2', 7)],
    };

    it('alocar ao projeto pergunta de qual endereço o saldo sai', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue(dois);
      renderWithProviders(<LancamentoForm tipo="ENTRADA" incorporado={incorporado} />);

      expect(await screen.findByRole('combobox', { name: /^Retirar de/ })).toBeInTheDocument();
      expect(screen.queryByRole('combobox', { name: 'Guardar em' })).not.toBeInTheDocument();
    });

    it('consumir do projeto não mexe em endereço: não pergunta nada', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue(dois);
      renderWithProviders(<LancamentoForm tipo="SAIDA" incorporado={incorporado} />);

      await screen.findByText('RES-10K');
      expect(screen.queryByRole('combobox', { name: /^Retirar de/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('combobox', { name: 'Guardar em' })).not.toBeInTheDocument();
    });

    it('devolver ao estoque pergunta em que endereço o saldo volta, e envia o escolhido', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue(dois);
      api.projetosApi.projetoMovimentacoesControllerSaida.mockResolvedValue(makeMovimentacao({ tipo: 'SAIDA' }));
      const user = userEvent.setup();
      renderWithProviders(<LancamentoForm tipo="SAIDA" incorporado={incorporado} />);
      await screen.findByText('RES-10K');

      await user.click(screen.getByRole('radio', { name: 'Devolver ao estoque' }));
      await vi.waitFor(() => expect(screen.getByRole('combobox', { name: 'Guardar em' })).toBeEnabled());
      await escolherLocal(user, 'Guardar em', ['Estante', 'Gaveta 1']);
      await user.type(screen.getByLabelText(/^Quantidade/), '2');
      await user.click(screen.getByRole('button', { name: 'Registrar saída' }));

      await waitFor(() => expect(api.projetosApi.projetoMovimentacoesControllerSaida).toHaveBeenCalled());
      expect(api.projetosApi.projetoMovimentacoesControllerSaida.mock.calls[0][0].saidaDoProjetoDto).toMatchObject({
        motivo: 'DEVOLUCAO_AO_ESTOQUE',
        quantidade: 2,
        localizacaoId: 2,
      });
    });
  });
});
