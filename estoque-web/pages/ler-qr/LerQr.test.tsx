import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, makeItem, makeMovimentacao } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { LerQr } from './LerQr';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itemEnderecosControllerListarDoItem: vi.fn(),
  },
  localizacoesApi: {
    localizacoesControllerArvore: vi.fn(),
    localizacoesControllerFindAll: vi.fn(),
  },
  usuariosApi: { usuariosControllerResponsaveis: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerEntrada: vi.fn(),
    movimentacoesControllerSaida: vi.fn(),
  },
  transferenciasApi: { transferenciasControllerCriar: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const zxing = vi.hoisted(() => ({ decodeFromVideoDevice: vi.fn(), parar: vi.fn() }));
vi.mock('@zxing/browser', () => ({
  BrowserQRCodeReader: class {
    decodeFromVideoDevice = zxing.decodeFromVideoDevice;
  },
}));

const no = (
  id: number,
  nome: string,
  extra: Record<string, unknown> = {},
  filhos: unknown[] = [],
) => ({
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
  temFilhosAtivos: filhos.length > 0,
  filhos,
  ...extra,
});

const GAVETA_A = no(2, 'Gaveta A', { paiId: 1, caminho: 'Armário > Gaveta A' });
const GAVETA_B = no(3, 'Gaveta B', { paiId: 1, caminho: 'Armário > Gaveta B' });
const ARVORE = {
  itens: [no(1, 'Armário', { temFilhosAtivos: true }, [GAVETA_A, GAVETA_B])],
};

const endereco = (localizacaoId: number, caminho: string, quantidade: number) => ({
  localizacaoId,
  codigo: `END-${localizacaoId}`,
  nome: caminho.split(' > ').at(-1),
  caminho,
  sistema: false,
  quantidade,
  volume: 0,
});

/** O que o leitor USB faz: digita o texto de uma vez (sem pausa entre as teclas) e termina com Enter. */
function ler(texto: string) {
  for (const tecla of texto) fireEvent.keyDown(document.body, { key: tecla });
  fireEvent.keyDown(document.body, { key: 'Enter' });
}

const item = (id: number, extra: Record<string, unknown> = {}) =>
  makeItem({ id, codigo: `COD-${id}`, descricao: `Item ${id}`, unidade: 'UN', unidadeFracionavel: false, np: null, ...extra });

const ENDERECOS: Record<number, ReturnType<typeof endereco>[]> = {
  1: [endereco(2, 'Armário > Gaveta A', 5), endereco(3, 'Armário > Gaveta B', 1)],
  2: [endereco(2, 'Armário > Gaveta A', 4)],
  3: [endereco(3, 'Armário > Gaveta B', 9)],
};

const operacao = (nome: string) => screen.getByRole('radio', { name: nome });

describe('Ler QR', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  });

  beforeEach(() => {
    vi.resetAllMocks();
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue(ARVORE);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([
      no(1, 'Armário', { temFilhosAtivos: true }),
      GAVETA_A,
      GAVETA_B,
    ]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerFindById.mockImplementation(({ id }: { id: number }) =>
      id === 404 ? Promise.reject(httpError(404, { error: 'NAO_ENCONTRADO', message: 'Item não encontrado.' })) : Promise.resolve(item(id)),
    );
    api.itensApi.itemEnderecosControllerListarDoItem.mockImplementation(({ id }: { id: number }) =>
      Promise.resolve({ itens: ENDERECOS[id] ?? [] }),
    );
    api.movimentacoesApi.movimentacoesControllerEntrada.mockResolvedValue(makeMovimentacao());
    api.movimentacoesApi.movimentacoesControllerSaida.mockResolvedValue(makeMovimentacao());
    api.transferenciasApi.transferenciasControllerCriar.mockResolvedValue({ movimentacoes: [makeMovimentacao()] });
    renderWithProviders(<LerQr />);
  });

  it('Transferência: lê origem, destino e itens; o mesmo item de novo soma 1; confirma tudo numa chamada', async () => {
    const user = userEvent.setup();
    await user.click(operacao('Transferência'));
    await screen.findByRole('combobox', { name: 'De' });

    ler('END:END-2');
    expect(await screen.findByText(/Origem lida: Armário > Gaveta A/)).toBeInTheDocument();
    ler('END:END-3');
    expect(await screen.findByText(/Destino lido: Armário > Gaveta B/)).toBeInTheDocument();
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);
    ler('ITM:2');
    await waitFor(() => expect(screen.getByLabelText('Quantidade de COD-2')).toHaveValue('2'));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Confirmar transferência' }));

    await waitFor(() => expect(api.transferenciasApi.transferenciasControllerCriar).toHaveBeenCalledTimes(1));
    const chamada = api.transferenciasApi.transferenciasControllerCriar.mock.calls[0][0];
    expect(chamada.createTransferenciaDto).toEqual({
      origemId: 2,
      destinoId: 3,
      observacao: undefined,
      itens: [{ itemId: 2, quantidade: 2 }],
    });
    expect(chamada.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Itens do lote' })).not.toBeInTheDocument());
  });

  it('Transferência: item sem saldo na origem é recusado na leitura', async () => {
    const user = userEvent.setup();
    await user.click(operacao('Transferência'));
    ler('END:END-2');
    await screen.findByText(/Origem lida/);

    ler('ITM:3');

    expect(await screen.findByText(/COD-3 não tem saldo na origem/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Itens do lote' })).not.toBeInTheDocument();
  });

  it('Transferência: a quantidade não passa do disponível na origem e não deixa confirmar', async () => {
    const user = userEvent.setup();
    await user.click(operacao('Transferência'));
    ler('END:END-2');
    ler('END:END-3');
    ler('ITM:2');
    const quantidade = await screen.findByLabelText('Quantidade de COD-2');

    await user.clear(quantidade);
    await user.type(quantidade, '9');

    expect(await screen.findByText(/Saldo insuficiente neste endereço: disponível 4 UN/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar transferência' }));
    expect(api.transferenciasApi.transferenciasControllerCriar).not.toHaveBeenCalled();
  });

  it('Saída: item em dois endereços sem local lido fica pendente e não confirma até escolher', async () => {
    const user = userEvent.setup();
    await user.click(operacao('Saída'));

    ler('ITM:1');
    await screen.findByText(/Item lido: COD-1/);

    expect(screen.getByRole('combobox', { name: 'Retirar COD-1 de' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar saídas' }));
    expect(await screen.findByText(/Escolha de onde sai o saldo/)).toBeInTheDocument();
    expect(api.movimentacoesApi.movimentacoesControllerSaida).not.toHaveBeenCalled();
  });

  it('Saída: o local lido resolve o endereço e vai na chamada, com o motivo do lote e a chave da linha', async () => {
    const user = userEvent.setup();
    await user.click(operacao('Saída'));
    ler('END:END-3');
    await screen.findByText(/Local lido/);
    ler('ITM:1');
    await screen.findByText(/Item lido: COD-1/);
    expect(screen.queryByRole('combobox', { name: 'Retirar COD-1 de' })).not.toBeInTheDocument();
    expect(screen.getByText(/Sai de: Armário > Gaveta B · disponível 1 UN/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirmar saídas' }));

    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerSaida).toHaveBeenCalledTimes(1));
    const chamada = api.movimentacoesApi.movimentacoesControllerSaida.mock.calls[0][0];
    expect(chamada.createSaidaDto).toMatchObject({ itemId: 1, quantidade: 1, motivo: 'CONSUMO', localizacaoId: 3 });
    expect(chamada.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('Entrada: vai para o local lido, com o motivo escolhido para o lote', async () => {
    const user = userEvent.setup();
    ler('END:END-3');
    await screen.findByText(/Local lido/);
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);
    await user.click(screen.getByRole('radio', { name: 'Devolução' }));

    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));

    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(1));
    expect(api.movimentacoesApi.movimentacoesControllerEntrada.mock.calls[0][0].createEntradaDto).toMatchObject({
      itemId: 2,
      quantidade: 1,
      motivo: 'DEVOLUCAO',
      localizacaoId: 3,
    });
  });

  it('falha numa linha não trava as outras: as demais seguem, a que falhou fica com o motivo e a mesma chave', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada
      .mockRejectedValueOnce(httpError(409, { error: 'X', message: 'Item em manutenção.' }))
      .mockResolvedValue(makeMovimentacao());
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);
    ler('ITM:3');
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));

    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(2));
    const lista = await screen.findByRole('list', { name: 'Itens do lote' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(1);
    expect(within(lista).getByText('COD-2')).toBeInTheDocument();
    expect(within(lista).getAllByText('Item em manutenção.').length).toBeGreaterThan(0);
    expect(await screen.findByText(/1 linha registrada/)).toBeInTheDocument();
    expect(screen.getByText(/1 linha continua no lote/)).toBeInTheDocument();
  });

  it('falha de rede mantém a chave da linha; recusa definitiva (4xx) gera uma nova', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(httpError(422, { error: 'X', message: 'Recusado.' }))
      .mockResolvedValue(makeMovimentacao());
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);

    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));
    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(1));
    await screen.findByText(/1 linha ficou com envio incerto/);
    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));
    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(2));
    await screen.findByText(/1 linha ficou com envio incerto/);
    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));
    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(3));
    await screen.findAllByText('Recusado.');
    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));
    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(4));

    const chaves = api.movimentacoesApi.movimentacoesControllerEntrada.mock.calls.map((c) => c[0].idempotencyKey);
    expect(chaves[1]).toBe(chaves[0]);
    expect(chaves[2]).toBe(chaves[0]);
    expect(chaves[3]).not.toBe(chaves[0]);
  });

  it('T-01: depois de falha incerta, a linha fica congelada; 409 CHAVE_IDEMPOTENCIA_REUTILIZADA NÃO gera chave nova', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(
        httpError(409, { error: 'CHAVE_IDEMPOTENCIA_REUTILIZADA', message: 'Esta chave já foi usada.' }),
      )
      .mockResolvedValue(makeMovimentacao());
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);
    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));
    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(1));
    expect((await screen.findAllByText(/Envio incerto/)).length).toBeGreaterThan(0);
    // releitura não soma e a quantidade não se edita
    ler('ITM:2');
    expect(await screen.findByText(/COD-2 tem um envio incerto/)).toBeInTheDocument();
    expect(screen.getByLabelText('Quantidade de COD-2')).toHaveValue('1');
    expect(screen.getByLabelText('Quantidade de COD-2')).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));
    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(2));
    await screen.findAllByText(/Envio incerto/);
    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));
    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(3));

    const chamadas = api.movimentacoesApi.movimentacoesControllerEntrada.mock.calls.map((c) => c[0]);
    expect(new Set(chamadas.map((c) => c.idempotencyKey)).size).toBe(1);
    expect(chamadas.map((c) => c.createEntradaDto.quantidade)).toEqual([1, 1, 1]);
  });

  it('T-01: Transferência com falha incerta congela o lote (mesma chave e corpo, leitura recusada)', async () => {
    const user = userEvent.setup();
    api.transferenciasApi.transferenciasControllerCriar
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(httpError(409, { error: 'CHAVE_IDEMPOTENCIA_REUTILIZADA', message: 'Já usada.' }))
      .mockResolvedValue({ movimentacoes: [makeMovimentacao()] });
    await user.click(operacao('Transferência'));
    ler('END:END-2');
    await screen.findByText(/Origem lida/);
    ler('END:END-3');
    await screen.findByText(/Destino lido/);
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);
    await user.click(screen.getByRole('button', { name: 'Confirmar transferência' }));
    await screen.findAllByText(/Envio incerto/);
    ler('ITM:1');
    expect(await screen.findByText(/Aguarde: o lote tem um envio incerto/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar transferência' }));
    await waitFor(() => expect(api.transferenciasApi.transferenciasControllerCriar).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole('button', { name: 'Confirmar transferência' }));
    await waitFor(() => expect(api.transferenciasApi.transferenciasControllerCriar).toHaveBeenCalledTimes(3));
    const chamadas = api.transferenciasApi.transferenciasControllerCriar.mock.calls.map((c) => c[0]);
    expect(new Set(chamadas.map((c) => c.idempotencyKey)).size).toBe(1);
    expect(chamadas.every((c) => c.createTransferenciaDto.itens.length === 1)).toBe(true);
  });

  it('T-02: com o foco na Quantidade, a leitura do leitor entra como item e não muda a quantidade', async () => {
    const user = userEvent.setup();
    ler('ITM:2');
    const qtd = await screen.findByLabelText('Quantidade de COD-2');
    await user.click(qtd);
    await user.keyboard('ITM:3{Enter}');
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    expect(qtd).toHaveValue('1');
  });

  it('T-03: leitura durante o envio é recusada com aviso e não se perde em silêncio', async () => {
    const user = userEvent.setup();
    let liberar: (v: unknown) => void = () => undefined;
    api.movimentacoesApi.movimentacoesControllerEntrada.mockReturnValueOnce(new Promise((r) => (liberar = r)));
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);
    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));
    await waitFor(() => expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(1));
    ler('ITM:2');
    expect(await screen.findByText(/Aguarde o envio terminar/)).toBeInTheDocument();
    expect(screen.getByLabelText('Quantidade de COD-2')).toHaveValue('1');
    liberar(makeMovimentacao());
    await screen.findByText(/1 linha registrada/);
  });

  it('T-04: código que não é etiqueta lido pelo leitor USB mostra o aviso', async () => {
    ler('7891234567895');
    expect(await screen.findByText(/“7891234567895” não é uma etiqueta deste estoque/)).toBeInTheDocument();
  });

  it('T-05: "ENDÇ" (leitor em teclado US) vale como END:', async () => {
    ler('ENDÇEND-2');
    expect(await screen.findByText(/Local lido: Armário > Gaveta A/)).toBeInTheDocument();
  });

  it('T-08: Transferência sem origem não mostra o "Retirar ... de" na linha', async () => {
    const user = userEvent.setup();
    await user.click(operacao('Transferência'));
    ler('ITM:1');
    await screen.findByText(/Item lido: COD-1/);
    expect(screen.queryByRole('combobox', { name: 'Retirar COD-1 de' })).not.toBeInTheDocument();
  });

  it('clique duplo em Confirmar envia uma vez só', async () => {
    const user = userEvent.setup();
    let liberar: (v: unknown) => void = () => undefined;
    api.movimentacoesApi.movimentacoesControllerEntrada.mockReturnValue(new Promise((r) => (liberar = r)));
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);

    await user.dblClick(screen.getByRole('button', { name: 'Confirmar entradas' }));
    liberar(makeMovimentacao());

    await waitFor(() => expect(screen.queryByRole('list', { name: 'Itens do lote' })).not.toBeInTheDocument());
    expect(api.movimentacoesApi.movimentacoesControllerEntrada).toHaveBeenCalledTimes(1);
  });

  it('o que não é etiqueta deste estoque é recusado sem mexer no lote', async () => {
    ler('END:XYZ');
    expect(await screen.findByText('Local não encontrado: XYZ.')).toBeInTheDocument();

    ler('ITM:404');
    expect(await screen.findByText('Item não encontrado (ITM:404).')).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: 'x' });
    expect(screen.queryByRole('list', { name: 'Itens do lote' })).not.toBeInTheDocument();
  });

  it('local com outros dentro é recusado, dizendo para ler o do fim da árvore', async () => {
    ler('END:END-1');

    expect(await screen.findByText(/Armário tem outros locais dentro/)).toBeInTheDocument();
  });

  it('item baixado não entra no lote', async () => {
    api.itensApi.itensControllerFindById.mockResolvedValue(item(2, { status: 'BAIXADO' }));

    ler('ITM:2');

    expect(await screen.findByText(/COD-2 está baixado/)).toBeInTheDocument();
  });

  it('depois de confirmar o lote, não sobra o aviso "Leia ao menos um item"', async () => {
    const user = userEvent.setup();
    ler('ITM:2');
    await screen.findByText(/Item lido: COD-2/);

    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));

    expect(await screen.findByText(/1 linha registrada/)).toBeInTheDocument();
    expect(screen.queryByText('Leia ao menos um item.')).not.toBeInTheDocument();
  });

  it('sem nenhum item lido, o botão de confirmar não envia nada', async () => {
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Confirmar entradas' }));

    expect(api.movimentacoesApi.movimentacoesControllerEntrada).not.toHaveBeenCalled();
  });

  it('com a câmera aberta, o resultado de cada leitura aparece DENTRO da janela, acima do vídeo', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn() } });
    let aoDecodificar: (r: { getText: () => string }) => void = () => undefined;
    zxing.decodeFromVideoDevice.mockImplementation(async (_i: unknown, _v: unknown, callback: typeof aoDecodificar) => {
      aoDecodificar = callback;
      return { stop: zxing.parar };
    });
    await user.click(screen.getByRole('button', { name: 'Usar a câmera' }));
    const janela = await screen.findByRole('dialog', { name: 'Câmera para ler QR' });
    await waitFor(() => expect(zxing.decodeFromVideoDevice).toHaveBeenCalled());

    aoDecodificar({ getText: () => 'ITM:2' });

    expect(await within(janela).findByText(/Item lido: COD-2/)).toBeInTheDocument();
    expect(within(janela).getByText('1 item no lote')).toBeInTheDocument();

    aoDecodificar({ getText: () => 'http://exemplo.com' });
    expect(await within(janela).findByText(/não é uma etiqueta deste estoque/)).toBeInTheDocument();
  });

  it('trocar origem e destino na Transferência', async () => {
    const user = userEvent.setup();
    await user.click(operacao('Transferência'));
    ler('END:END-2');
    ler('END:END-3');
    await screen.findByText(/Destino lido/);

    await user.click(screen.getByRole('button', { name: 'Trocar origem e destino' }));

    expect(screen.getByRole('combobox', { name: 'De' })).toHaveValue('Armário > Gaveta B');
    expect(screen.getByRole('combobox', { name: 'Para' })).toHaveValue('Armário > Gaveta A');
  });
});
