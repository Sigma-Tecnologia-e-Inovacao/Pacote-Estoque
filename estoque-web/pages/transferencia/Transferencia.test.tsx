import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, makeItem, makeMovimentacao } from '../../test/fixtures';
import { escolherLocal } from '../../test/arvore';
import { renderWithProviders } from '../../test/render';
import { Transferencia } from './Transferencia';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
    itemEnderecosControllerListarDoItem: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  transferenciasApi: { transferenciasControllerCriar: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const endereco = (localizacaoId: number, caminho: string, quantidade: number, volume = 0) => ({
  localizacaoId,
  codigo: `END-${localizacaoId}`,
  nome: caminho.split(' > ').at(-1) as string,
  caminho,
  sistema: false,
  quantidade,
  volume,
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

const renderTela = (rota = '/transferencia?itemId=1&origemId=2') =>
  renderWithProviders(
    <Routes>
      <Route path="/transferencia" element={<Transferencia />} />
    </Routes>,
    { route: rota },
  );

const origemCombo = () => screen.getByRole('combobox', { name: /^De/ });

describe('Transferência entre endereços', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({ items: [], meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } });
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem({ quantidade: 12, unidade: 'UN' }));
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
      itens: [endereco(2, 'Estante > Gaveta 1', 5, 3), endereco(3, 'Estante > Gaveta 2', 7)],
    });
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([
      local(1, 'Estante', { temFilhosAtivos: true }),
      local(2, 'Gaveta 1', { paiId: 1, caminho: 'Estante > Gaveta 1' }),
      local(3, 'Gaveta 2', { paiId: 1, caminho: 'Estante > Gaveta 2' }),
      local(4, 'Sala 7'),
    ]);
    api.transferenciasApi.transferenciasControllerCriar.mockResolvedValue({ movimentacoes: [makeMovimentacao({ tipo: 'TRANSFERENCIA', motivo: 'TRANSFERENCIA', quantidade: 2 })] });
  });

  it('abre com o item e a origem do link já escolhidos, e mostra o disponível', async () => {
    renderTela();

    expect(await screen.findByText('RES-10K')).toBeInTheDocument();
    await screen.findByText(/Disponível neste endereço: 5 UN\./);
    expect(origemCombo()).toHaveValue('Estante > Gaveta 1');
  });

  it('com um endereço só a origem é ele, sem perguntar', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [endereco(3, 'Estante > Gaveta 2', 12)] });
    renderTela('/transferencia?itemId=1');

    await screen.findByText(/Disponível neste endereço: 12 UN\./);
    expect(origemCombo()).toHaveValue('Estante > Gaveta 2');
  });

  it('item sem saldo em nenhum endereço avisa e não deixa transferir', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [] });
    renderTela('/transferencia?itemId=1');

    expect(await screen.findByText(/não tem saldo em nenhum endereço/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Transferir' })).toBeDisabled();
  });

  it('envia a transferência com origem, destino, quantidade e a chave de idempotência', async () => {
    const user = userEvent.setup();
    renderTela();
    await screen.findByText(/Disponível neste endereço: 5 UN\./);

    await escolherLocal(user, /^Para/, ['Estante', 'Gaveta 2']);
    await user.type(screen.getByLabelText(/^Quantidade/), '2');
    await user.type(screen.getByLabelText('Observação'), 'arrumação');
    await user.click(screen.getByRole('button', { name: 'Transferir' }));

    await waitFor(() => expect(api.transferenciasApi.transferenciasControllerCriar).toHaveBeenCalled());
    const chamada = api.transferenciasApi.transferenciasControllerCriar.mock.calls[0][0];
    expect(chamada.createTransferenciaDto).toEqual({
      origemId: 2,
      destinoId: 3,
      observacao: 'arrumação',
      itens: [{ itemId: 1, quantidade: 2, volume: undefined }],
    });
    expect(chamada.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    // O formulário volta limpo para a próxima transferência.
    await waitFor(() => expect(screen.getByLabelText(/^Quantidade/)).toHaveValue(''));
  });

  it('sem destino, ou com destino igual à origem, não envia e diz por quê', async () => {
    const user = userEvent.setup();
    renderTela();
    await screen.findByText(/Disponível neste endereço: 5 UN\./);
    await user.type(screen.getByLabelText(/^Quantidade/), '2');

    await user.click(screen.getByRole('button', { name: 'Transferir' }));
    expect(await screen.findByText('Escolha o endereço de destino.')).toBeInTheDocument();

    await escolherLocal(user, /^Para/, ['Estante', 'Gaveta 1']);
    await user.click(screen.getByRole('button', { name: 'Transferir' }));
    expect(await screen.findByText('O destino precisa ser diferente da origem.')).toBeInTheDocument();
    expect(api.transferenciasApi.transferenciasControllerCriar).not.toHaveBeenCalled();
  });

  it('a quantidade não passa do que a origem tem', async () => {
    const user = userEvent.setup();
    renderTela();
    await screen.findByText(/Disponível neste endereço: 5 UN\./);

    await user.type(screen.getByLabelText(/^Quantidade/), '6');

    expect(await screen.findByText('Saldo insuficiente neste endereço: disponível 5 UN.')).toBeInTheDocument();
  });

  it('o volume não passa do que a origem tem', async () => {
    const user = userEvent.setup();
    renderTela();
    await screen.findByText(/Disponível neste endereço: 5 UN\./);

    await user.type(screen.getByLabelText(/^Volume/), '4');

    expect(await screen.findByText('Volume insuficiente neste endereço: disponível 3.')).toBeInTheDocument();
  });

  it('quantidade fracionada é recusada em unidade que só aceita inteiros', async () => {
    const user = userEvent.setup();
    renderTela();
    await screen.findByText(/Disponível neste endereço: 5 UN\./);

    await user.type(screen.getByLabelText(/^Quantidade/), '1,5');

    expect(await screen.findByText(/inteiro/i)).toBeInTheDocument();
  });

  it('mostra a recusa do servidor (409) junto do botão', async () => {
    api.transferenciasApi.transferenciasControllerCriar.mockRejectedValue(
      httpError(409, { error: 'ORIGEM_SEM_SALDO', message: 'A origem não tem saldo suficiente: disponível 1 UN.' }),
    );
    const user = userEvent.setup();
    renderTela();
    await screen.findByText(/Disponível neste endereço: 5 UN\./);
    await escolherLocal(user, /^Para/, ['Sala 7']);
    await user.type(screen.getByLabelText(/^Quantidade/), '2');
    await user.click(screen.getByRole('button', { name: 'Transferir' }));

    expect(await screen.findByText('A origem não tem saldo suficiente: disponível 1 UN.')).toBeInTheDocument();
  });

  it('409 CHAVE_IDEMPOTENCIA_REUTILIZADA mantém a chave: o clique seguinte não duplica a transferência (T-01)', async () => {
    api.transferenciasApi.transferenciasControllerCriar
      .mockRejectedValueOnce(httpError(409, { error: 'CHAVE_IDEMPOTENCIA_REUTILIZADA', message: 'Chave já usada.' }))
      .mockRejectedValueOnce(httpError(409, { error: 'CHAVE_IDEMPOTENCIA_REUTILIZADA', message: 'Chave já usada.' }));
    const user = userEvent.setup();
    renderTela();
    await screen.findByText(/Disponível neste endereço: 5 UN./);
    await escolherLocal(user, /^Para/, ['Sala 7']);
    await user.type(screen.getByLabelText(/^Quantidade/), '2');

    await user.click(screen.getByRole('button', { name: 'Transferir' }));
    await screen.findByText(/Confira o histórico do item/);
    await user.click(screen.getByRole('button', { name: 'Transferir' }));
    await waitFor(() => expect(api.transferenciasApi.transferenciasControllerCriar).toHaveBeenCalledTimes(2));

    const [primeira, segunda] = api.transferenciasApi.transferenciasControllerCriar.mock.calls.map(c => c[0].idempotencyKey);
    expect(segunda).toBe(primeira);
  });

  it('item baixado não aceita transferência', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem({ status: 'BAIXADO' }));
    renderTela();

    expect(await screen.findByText('Este item está baixado e não aceita movimentação.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Transferir' })).toBeDisabled();
  });
});
