import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import { httpError, makeItem, makeLogado } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { EnderecosDoItem } from './EnderecosDoItem';

const api = vi.hoisted(() => ({
  itensApi: { itemEnderecosControllerListarDoItem: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const endereco = (extra: Record<string, unknown> = {}) => ({
  localizacaoId: 10,
  codigo: 'END-0010',
  nome: 'Gaveta 1',
  caminho: 'Estante > Andar 1 > Gaveta 1',
  sistema: false,
  quantidade: 5,
  volume: 2,
  ...extra,
});

const mostrar = (usuario = makeLogado(), item = makeItem({ id: 7, unidade: 'UN' })) =>
  renderWithProviders(<EnderecosDoItem item={item} />, { usuario });

describe('Onde está (endereços do item)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('mostra o caminho, a quantidade e o volume de cada endereço, na unidade do item', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
      itens: [
        endereco(),
        endereco({ localizacaoId: 11, codigo: 'END-0011', nome: 'Oficina', caminho: 'Oficina', quantidade: 1.5, volume: 0 }),
      ],
    });
    mostrar();

    expect(await screen.findByText('Estante > Andar 1 > Gaveta 1')).toBeInTheDocument();
    expect(screen.getByText('Oficina')).toBeInTheDocument();
    expect(screen.getByText('5 UN')).toBeInTheDocument();
    expect(screen.getByText('1,5 UN')).toBeInTheDocument();
    expect(screen.getByText('Volume 2')).toBeInTheDocument();
    expect(screen.getByText('Volume 0')).toBeInTheDocument();
    expect(api.itensApi.itemEnderecosControllerListarDoItem).toHaveBeenCalledWith({ id: 7 });
  });

  it('mostra o Sem endereço e o Recebimento pelo nome do local de sistema', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({
      itens: [
        endereco({ localizacaoId: 1, codigo: 'SEM-END', nome: 'Sem endereço', caminho: 'Sem endereço', sistema: true, quantidade: 3 }),
        endereco({ localizacaoId: 2, codigo: 'RECEB', nome: 'Recebimento', caminho: 'Recebimento', sistema: true, quantidade: 4 }),
      ],
    });
    mostrar();

    expect(await screen.findByText('Sem endereço')).toBeInTheDocument();
    expect(screen.getByText('Recebimento')).toBeInTheDocument();
  });

  it('sem saldo em nenhum endereço, diz isso em vez de uma lista vazia', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [] });
    mostrar();

    expect(await screen.findByText('Sem saldo em nenhum endereço.')).toBeInTheDocument();
  });

  it('enquanto carrega, mostra o carregamento', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockReturnValue(new Promise(() => undefined));
    mostrar();

    expect(await screen.findByText(/Carregando endereços/)).toBeInTheDocument();
  });

  it('se a API recusa, mostra a mensagem dela e permite tentar de novo', async () => {
    const user = userEvent.setup();
    api.itensApi.itemEnderecosControllerListarDoItem.mockRejectedValueOnce(httpError(500, { message: 'Não deu para ler os endereços.' }));
    mostrar();

    expect(await screen.findByText('Não deu para ler os endereços.')).toBeInTheDocument();
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [endereco()] });
    await user.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    expect(await screen.findByText('Estante > Andar 1 > Gaveta 1')).toBeInTheDocument();
  });

  it.each([Perfil.Editor, Perfil.Admin])('quem edita só tem o botão de transferir (nenhum outro botão) para o perfil %s', async perfil => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [endereco()] });
    mostrar(makeLogado({ perfil }));

    await screen.findByText('Estante > Andar 1 > Gaveta 1');
    expect(screen.getAllByRole('button').map(botao => botao.textContent)).toEqual(['Transferir']);
  });

  it('é só de leitura para o Visualizador: nenhum botão', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [endereco()] });
    mostrar(makeLogado({ perfil: Perfil.Visualizador }));

    await screen.findByText('Estante > Andar 1 > Gaveta 1');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('o bloco tem um título que o identifica na página', async () => {
    api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue({ itens: [] });
    mostrar();

    expect(await screen.findByRole('heading', { name: 'Onde está' })).toBeInTheDocument();
  });

  describe('Transferir a partir do endereço', () => {
    const doisEnderecos = {
      itens: [endereco(), endereco({ localizacaoId: 11, codigo: 'END-0011', nome: 'Oficina', caminho: 'Oficina', quantidade: 1 })],
    };

    it('o editor vê "Transferir" em cada endereço; quem só lê, não', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue(doisEnderecos);
      const { unmount } = mostrar(makeLogado({ perfil: Perfil.Editor }));
      expect(await screen.findByRole('button', { name: 'Transferir de Estante > Andar 1 > Gaveta 1' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Transferir de Oficina' })).toBeInTheDocument();
      unmount();

      mostrar(makeLogado({ perfil: Perfil.Visualizador }));
      await screen.findByText('Estante > Andar 1 > Gaveta 1');
      expect(screen.queryByRole('button', { name: /^Transferir de/ })).not.toBeInTheDocument();
    });

    it('abre a transferência com o item e a origem já escolhidos', async () => {
      api.itensApi.itemEnderecosControllerListarDoItem.mockResolvedValue(doisEnderecos);
      const user = userEvent.setup();
      renderWithProviders(
        <Routes>
          <Route path="/" element={<EnderecosDoItem item={makeItem({ id: 7, unidade: 'UN' })} />} />
          <Route path="/transferencia" element={<Destino />} />
        </Routes>,
        { usuario: makeLogado({ perfil: Perfil.Editor }) },
      );

      await user.click(await screen.findByRole('button', { name: 'Transferir de Oficina' }));

      expect(await screen.findByText('/transferencia?itemId=7&origemId=11')).toBeInTheDocument();
    });
  });
});

function Destino() {
  const local = useLocation();
  return <p>{local.pathname + local.search}</p>;
}
