import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { escolherLocal } from '../../test/arvore';
import { makeItem } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemForm } from './ItemForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerCreate: vi.fn(),
    itensControllerUpdate: vi.fn(),
    itemEnderecosControllerListarDoItem: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  unidadesApi: { unidadesControllerFindAll: vi.fn() },
  fabricantesApi: { fabricantesControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const vazio = { itens: 0, movimentacoes: 0 };
const local = (id: number, nome: string, extra: Record<string, unknown> = {}) => ({
  id,
  nome,
  ativo: true,
  usos: vazio,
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
const endereco = (localizacaoId: number, caminho: string, quantidade: number) => ({
  localizacaoId,
  codigo: `END-${localizacaoId}`,
  nome: caminho,
  caminho,
  sistema: false,
  quantidade,
  volume: 0,
});

const renderEdicao = () =>
  renderWithProviders(
    <Routes>
      <Route path="/itens/:id/editar" element={<ItemForm />} />
    </Routes>,
    { route: '/itens/1/editar' },
  );

describe('Editar item: localização pela árvore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([{ id: 1, nome: 'Eletrônica', ativo: true, usos: vazio }]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([{ id: 1, nome: 'UN', ativo: true, usos: vazio }]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([
      local(1, 'Estante', { temFilhosAtivos: true }),
      local(2, 'Gaveta 1', { paiId: 1, caminho: 'Estante > Gaveta 1' }),
      local(3, 'Gaveta 2', { paiId: 1, caminho: 'Estante > Gaveta 2' }),
    ]);
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem({ localizacao: 'Estante > Gaveta 1', localizacaoId: 2 }));
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [endereco(2, 'Estante > Gaveta 1', 5)] });
  });

  it('o campo mostra o local do item e se troca pela árvore em um modal', async () => {
    const user = userEvent.setup();
    renderEdicao();
    await screen.findByDisplayValue('RES-10K');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Localização' })).toHaveValue('Estante > Gaveta 1'));

    await escolherLocal(user, 'Localização', ['Estante', 'Gaveta 2']);

    expect(screen.getByRole('combobox', { name: 'Localização' })).toHaveValue('Estante > Gaveta 2');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('salva o local pelo ID (vale para caminho de qualquer tamanho) e só manda quando a pessoa o troca (L-02)', async () => {
    api.itensApi.itensControllerUpdate.mockResolvedValue(makeItem());
    const user = userEvent.setup();
    renderEdicao();
    await screen.findByDisplayValue('RES-10K');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Localização' })).toHaveValue('Estante > Gaveta 1'));

    await escolherLocal(user, 'Localização', ['Estante', 'Gaveta 2']);
    await user.click(screen.getByRole('button', { name: /Salvar/ }));

    await waitFor(() => expect(api.itensApi.itensControllerUpdate).toHaveBeenCalled());
    const dto = api.itensApi.itensControllerUpdate.mock.calls[0][0].updateItemDto;
    expect(dto.localizacaoId).toBe(3);
    expect(dto).not.toHaveProperty('localizacao');
  });

  it('sem trocar o local, a edição do item não manda localização nenhuma (nem o id nem o texto)', async () => {
    api.itensApi.itensControllerUpdate.mockResolvedValue(makeItem());
    const user = userEvent.setup();
    renderEdicao();
    await screen.findByDisplayValue('RES-10K');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Localização' })).toHaveValue('Estante > Gaveta 1'));

    await user.click(screen.getByRole('button', { name: /Salvar/ }));

    await waitFor(() => expect(api.itensApi.itensControllerUpdate).toHaveBeenCalled());
    const dto = api.itensApi.itensControllerUpdate.mock.calls[0][0].updateItemDto;
    expect(dto).not.toHaveProperty('localizacaoId');
    expect(dto).not.toHaveProperty('localizacao');
  });

  it('com saldo em mais de um endereço, o campo fica travado e manda usar Transferir', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
      itens: [endereco(2, 'Estante > Gaveta 1', 5), endereco(3, 'Estante > Gaveta 2', 7)],
    });
    renderEdicao();
    await screen.findByDisplayValue('RES-10K');

    expect(await screen.findByText('O item está em mais de um endereço. Use Transferir para mover o saldo.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Localização' })).toBeDisabled();
  });
});
