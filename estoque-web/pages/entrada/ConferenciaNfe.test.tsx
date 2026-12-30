import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TipoSugestaoLinha } from '../../api/generated';
import type {
  LinhaDaPreviaDto,
  PreviaNotaFiscalResponseDto,
} from '../../api/generated';
import { httpError, makeItem, makeMovimentacao } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ConferenciaNfe } from './ConferenciaNfe';

const api = vi.hoisted(() => ({
  notasFiscaisApi: {
    notasFiscaisControllerPrevia: vi.fn(),
    notasFiscaisControllerImportar: vi.fn(),
  },
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  unidadesApi: { unidadesControllerFindAll: vi.fn() },
  fabricantesApi: { fabricantesControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const XML = '<nfeProc>nota</nfeProc>';
const vazio = { itens: 0, movimentacoes: 0 };

const linha = (
  nItem: number,
  over: Partial<LinhaDaPreviaDto> = {},
): LinhaDaPreviaDto => ({
  nItem,
  codigoFornecedor: `COD-${nItem}`,
  descricao: `Produto ${nItem}`,
  ean: null,
  ncm: '70099200',
  cfop: '6106',
  unidade: 'UN',
  quantidade: 1,
  quantidadeOriginal: '1.0000',
  quantidadeInteira: true,
  valorUnitario: 10,
  valorTotal: 10,
  pedido: null,
  sugestao: {
    tipo: TipoSugestaoLinha.Nenhuma,
    itemNovo: {
      codigo: `COD-${nItem}`,
      descricao: `Produto ${nItem}`,
      unidade: 'UN',
      unidadeFracionavel: false,
      valorUnitario: 10,
    },
  },
  impedimentos: [],
  marcadaPorPadrao: true,
  ...over,
});

const previaCom = (
  linhas: LinhaDaPreviaDto[],
  over: Partial<PreviaNotaFiscalResponseDto> = {},
): PreviaNotaFiscalResponseDto => ({
  nota: {
    chave: '35261013743249000139550010001992121828639625',
    numero: '199212',
    serie: '1',
    emitidaEm: new Date('2026-10-14T17:33:00Z'),
    emitente: { cnpj: '13743249000139', nome: 'KEYENCE BRASIL' },
    destinatarioCnpj: '88379771000182',
    valorTotal: 2758.16,
    autorizada: true,
  },
  jaImportada: null,
  avisos: [],
  linhas,
  ...over,
});

/** Opens the conference screen the way the app does: with the XML in the router state. */
function Abrir() {
  const navigate = useNavigate();
  useEffect(() => {
    navigate('/entrada/nota-fiscal', { state: { xml: XML } });
  }, [navigate]);
  return null;
}

const renderTela = (rota = '/abrir') =>
  renderWithProviders(
    <Routes>
      <Route path="/abrir" element={<Abrir />} />
      <Route path="/entrada" element={<span>tela de entrada</span>} />
      <Route path="/entrada/nota-fiscal" element={<ConferenciaNfe />} />
      <Route path="/itens" element={<span>lista de itens</span>} />
    </Routes>,
    { route: rota },
  );

/** The table row of an item of the note, found through its "Importar" switch. */
const linhaDaTabela = (nItem: number) =>
  screen
    .getByRole('switch', { name: `Importar COD-${nItem}` })
    .closest('tr') as HTMLElement;

/** Chooses the category of the whole note (the combobox of the "Padrões" card). */
const escolherCategoriaDaNota = async (
  user: ReturnType<typeof userEvent.setup>,
) => {
  await user.click(
    screen.getByRole('combobox', { name: /Categoria dos itens novos/ }),
  );
  await user.click(await screen.findByRole('option', { name: 'Eletrônica' }));
};

describe('Conferência da NF-e', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'Eletrônica', ativo: true, usos: vazio },
    ]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([
      {
        id: 1,
        codigo: 'QA-P1',
        nome: 'Projeto QA 1',
        ativo: true,
        responsavel: null,
        usos: vazio,
      },
    ]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'UN', ativo: true, fracionavel: false, usos: vazio },
      { id: 2, nome: 'M', ativo: true, fracionavel: true, usos: vazio },
    ]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 8, totalItems: 0, totalPages: 0 },
    });
  });

  it('sem o XML (página recarregada) volta à área de arrastar', async () => {
    renderTela('/entrada/nota-fiscal');

    expect(
      await screen.findByText('Arraste o XML da nota aqui'),
    ).toBeInTheDocument();
    expect(
      api.notasFiscaisApi.notasFiscaisControllerPrevia,
    ).not.toHaveBeenCalled();
  });

  describe('a prévia', () => {
    it('lê a nota ao abrir (só uma vez) e mostra o cabeçalho e os itens', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1), linha(2)]),
      );

      renderTela();

      expect(await screen.findByText('KEYENCE BRASIL')).toBeInTheDocument();
      expect(screen.getByText('199212 · série 1')).toBeInTheDocument();
      expect(screen.getByText('Autorizada')).toBeInTheDocument();
      expect(
        api.notasFiscaisApi.notasFiscaisControllerPrevia,
      ).toHaveBeenCalledTimes(1);
      expect(
        api.notasFiscaisApi.notasFiscaisControllerPrevia,
      ).toHaveBeenCalledWith({
        previaNotaFiscalDto: { xml: XML },
      });
      expect(linhaDaTabela(1)).toBeInTheDocument();
      expect(linhaDaTabela(2)).toBeInTheDocument();
    });

    it('um XML recusado (422) mostra a mensagem do servidor e "Escolher outro arquivo"', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockRejectedValue(
        httpError(422, {
          statusCode: 422,
          error: 'NFE_INVALIDA',
          message: 'Nota de homologação (teste) não é aceita.',
        }),
      );
      const user = userEvent.setup();

      renderTela();

      expect(
        await screen.findByText('Nota de homologação (teste) não é aceita.'),
      ).toBeInTheDocument();
      await user.click(
        screen.getByRole('button', { name: 'Escolher outro arquivo' }),
      );
      expect(await screen.findByText('tela de entrada')).toBeInTheDocument();
    });

    it('mostra cada aviso da nota', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)], {
          avisos: [
            {
              codigo: 'SEM_PROTOCOLO' as never,
              mensagem: 'Nota sem protocolo de autorização.',
            },
          ],
        }),
      );

      renderTela();

      expect(
        await screen.findByText('Nota sem protocolo de autorização.'),
      ).toBeInTheDocument();
    });

    it('nota já importada: banner com quando e por quem, e a confirmação fica desligada', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)], {
          jaImportada: { em: new Date('2026-10-20T13:00:00Z'), por: 'ana' },
        }),
      );

      renderTela();

      expect(
        await screen.findByText(/Esta nota já foi importada/),
      ).toBeInTheDocument();
      expect(screen.getByText(/por ana/)).toBeInTheDocument();
      // "Ver itens" opens the list with the Nota fiscal filter filled (not the free search)
      expect(screen.getByRole('link', { name: 'Ver itens' })).toHaveAttribute(
        'href',
        '/itens?nf=199212',
      );
      expect(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      ).toBeDisabled();
    });
  });

  describe('as linhas', () => {
    it('vêm marcadas, e a que tem impedimento vem desmarcada com o motivo', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([
          linha(1),
          linha(2, {
            marcadaPorPadrao: false,
            impedimentos: [
              {
                codigo: 'ITEM_BAIXADO' as never,
                mensagem:
                  'O item COD-2 está baixado e não aceita movimentação.',
              },
            ],
          }),
        ]),
      );

      renderTela();
      await screen.findByText('KEYENCE BRASIL');

      expect(within(linhaDaTabela(1)).getByRole('switch')).toBeChecked();
      expect(within(linhaDaTabela(2)).getByRole('switch')).not.toBeChecked();
      expect(
        screen.getByText(/está baixado e não aceita movimentação/),
      ).toBeInTheDocument();
    });

    it('marcar e desmarcar muda o resumo do rodapé', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1), linha(2)]),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');

      expect(
        screen.getAllByText(/2 itens novos · .* · 0 ignorados/).length,
      ).toBeGreaterThan(0);
      await user.click(within(linhaDaTabela(2)).getByRole('switch'));

      expect(
        screen.getAllByText(/1 item novo · .* · 1 ignorado/).length,
      ).toBeGreaterThan(0);

      await user.click(screen.getByRole('button', { name: 'Desmarcar todos' }));
      expect(
        screen.getAllByText(/0 itens novos · .* · 2 ignorados/).length,
      ).toBeGreaterThan(0);
      await user.click(screen.getByRole('button', { name: 'Marcar todos' }));
      expect(screen.getAllByText(/2 itens novos/).length).toBeGreaterThan(0);
    });

    it('"Marcar todos" não liga a linha que o servidor disse que não pode entrar', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([
          linha(1),
          linha(2, {
            marcadaPorPadrao: false,
            impedimentos: [
              { codigo: 'ITEM_BAIXADO' as never, mensagem: 'baixado' },
            ],
          }),
        ]),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');

      await user.click(screen.getByRole('button', { name: 'Marcar todos' }));

      expect(within(linhaDaTabela(2)).getByRole('switch')).not.toBeChecked();
    });

    it('a sugestão do vínculo vem como "Item existente", com o item e o saldo', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([
          linha(1, {
            sugestao: {
              tipo: TipoSugestaoLinha.Vinculo,
              item: {
                id: 9,
                codigo: 'RES-10K',
                descricao: 'Resistor 10k',
                unidade: 'UN',
                unidadeFracionavel: false,
                status: 'DISPONIVEL',
                possuiNp: false,
                quantidade: 7,
                projetos: [],
              },
            },
          }),
        ]),
      );

      renderTela();
      await screen.findByText('KEYENCE BRASIL');

      expect(
        within(linhaDaTabela(1)).getByText('Sugerido pelo vínculo'),
      ).toBeInTheDocument();
      expect(within(linhaDaTabela(1)).getByText('RES-10K')).toBeInTheDocument();
      expect(
        within(linhaDaTabela(1)).getByText(/Saldo: 7 UN/),
      ).toBeInTheDocument();
      expect(
        within(linhaDaTabela(1)).getByRole('radio', { name: 'Item existente' }),
      ).toBeChecked();
    });

    it('trocar a ação para "Item existente" pede o item', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)]),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');

      await user.click(
        within(linhaDaTabela(1)).getByRole('radio', { name: 'Item existente' }),
      );

      expect(
        within(linhaDaTabela(1)).getByRole('combobox', { name: /Item/ }),
      ).toBeInTheDocument();
    });
  });

  describe('a quantidade (D1)', () => {
    it('fração em unidade só de inteiros trava a confirmação com a mensagem; digitar um inteiro libera', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([
          linha(1, {
            quantidade: 2.5,
            quantidadeOriginal: '2.5000',
            quantidadeInteira: false,
          }),
        ]),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');
      await escolherCategoriaDaNota(user);
      // The line came unmarked? No: no impedimento was sent, so it is marked with the fraction visible.
      const campo = within(linhaDaTabela(1)).getByLabelText(
        'Quantidade da linha 1',
      );
      expect(campo).toHaveValue('2,5');

      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );

      expect(
        await screen.findByText(/Informe um número inteiro/),
      ).toBeInTheDocument();
      expect(
        screen.getByText('Corrija as linhas com erro antes de confirmar.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.clear(campo);
      await user.type(campo, '3');
      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );
      expect(
        await screen.findByRole('dialog', { name: 'Confirmar importação' }),
      ).toBeInTheDocument();
    });

    it('em unidade fracionável (M) a mesma fração é aceita', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([
          linha(1, {
            unidade: 'M',
            quantidade: 2.5,
            quantidadeOriginal: '2.5000',
            quantidadeInteira: false,
            sugestao: {
              tipo: TipoSugestaoLinha.Nenhuma,
              itemNovo: {
                codigo: 'CABO',
                descricao: 'Cabo',
                unidade: 'M',
                unidadeFracionavel: true,
                valorUnitario: 3,
              },
            },
          }),
        ]),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');
      await escolherCategoriaDaNota(user);

      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );

      expect(
        await screen.findByRole('dialog', { name: 'Confirmar importação' }),
      ).toBeInTheDocument();
    });
  });

  describe('confirmar e importar', () => {
    it('a categoria é obrigatória para itens novos', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)]),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');

      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );

      expect(
        await screen.findByText('Escolha a categoria (da linha ou da nota).'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('sem nenhuma linha marcada não confirma', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)]),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');
      await user.click(screen.getByRole('button', { name: 'Desmarcar todos' }));

      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );

      expect(
        await screen.findByText('Marque ao menos uma linha para importar.'),
      ).toBeInTheDocument();
    });

    it('envia só as linhas marcadas, com o que o usuário escolheu, e uma Idempotency-Key', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1), linha(2), linha(3)]),
      );
      api.notasFiscaisApi.notasFiscaisControllerImportar.mockResolvedValue({
        notaFiscal: { id: 1, chave: 'c', numero: '199212' },
        itensCriados: [],
        entradas: [],
      });
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');
      await escolherCategoriaDaNota(user);
      await user.click(within(linhaDaTabela(2)).getByRole('switch')); // ignored
      const quantidade = within(linhaDaTabela(3)).getByLabelText(
        'Quantidade da linha 3',
      );
      await user.clear(quantidade);
      await user.type(quantidade, '4');

      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );
      const dialogo = await screen.findByRole('dialog', {
        name: 'Confirmar importação',
      });
      await user.click(
        within(dialogo).getByRole('button', { name: 'Importar' }),
      );

      await waitFor(() =>
        expect(
          api.notasFiscaisApi.notasFiscaisControllerImportar,
        ).toHaveBeenCalledTimes(1),
      );
      const pedido =
        api.notasFiscaisApi.notasFiscaisControllerImportar.mock.calls[0][0];
      expect(pedido.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
      expect(pedido.importarNotaFiscalDto).toMatchObject({
        xml: XML,
        categoriaIdPadrao: 1,
      });
      expect(pedido.importarNotaFiscalDto.linhas).toEqual([
        {
          nItem: 1,
          acao: 'CRIAR',
          quantidade: 1,
          novoItem: expect.objectContaining({
            codigo: 'COD-1',
            descricao: 'Produto 1',
            unidade: 'UN',
            valorUnitario: 10,
          }),
        },
        {
          nItem: 3,
          acao: 'CRIAR',
          quantidade: 4,
          novoItem: expect.objectContaining({ codigo: 'COD-3' }),
        },
      ]);
    });

    it('com projeto da nota, manda os projetoIds', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)]),
      );
      api.notasFiscaisApi.notasFiscaisControllerImportar.mockResolvedValue({
        notaFiscal: { id: 1, chave: 'c', numero: '199212' },
        itensCriados: [],
        entradas: [],
      });
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');
      await escolherCategoriaDaNota(user);
      await user.click(
        screen.getByRole('button', { name: /Escolha os projetos/ }),
      );
      await user.click(await screen.findByRole('checkbox', { name: /QA-P1/ }));
      await user.keyboard('{Escape}');

      expect(screen.getAllByText(/alocação a QA-P1/).length).toBeGreaterThan(0);
      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );
      await user.click(
        within(
          await screen.findByRole('dialog', { name: 'Confirmar importação' }),
        ).getByRole('button', { name: 'Importar' }),
      );

      await waitFor(() =>
        expect(
          api.notasFiscaisApi.notasFiscaisControllerImportar,
        ).toHaveBeenCalled(),
      );
      expect(
        api.notasFiscaisApi.notasFiscaisControllerImportar.mock.calls[0][0]
          .importarNotaFiscalDto.projetoIds,
      ).toEqual([1]);
    });

    it('duplo clique em "Importar" envia UMA importação', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)]),
      );
      let terminar: (valor: unknown) => void = () => undefined;
      api.notasFiscaisApi.notasFiscaisControllerImportar.mockReturnValue(
        new Promise(resolve => {
          terminar = resolve;
        }),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');
      await escolherCategoriaDaNota(user);
      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );
      const importar = within(
        await screen.findByRole('dialog', { name: 'Confirmar importação' }),
      ).getByRole('button', { name: 'Importar' });

      await user.dblClick(importar);

      expect(
        api.notasFiscaisApi.notasFiscaisControllerImportar,
      ).toHaveBeenCalledTimes(1);
      terminar({
        notaFiscal: { id: 1, chave: 'c', numero: '199212' },
        itensCriados: [],
        entradas: [],
      });
    });

    it('sucesso: tela de resultado com o que foi criado e lançado, e as consultas são atualizadas', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)]),
      );
      const criado = makeItem({
        id: 101,
        codigo: 'COD-1',
        descricao: 'Produto 1',
      });
      api.notasFiscaisApi.notasFiscaisControllerImportar.mockResolvedValue({
        notaFiscal: { id: 1, chave: 'c', numero: '199212' },
        itensCriados: [criado],
        entradas: [
          makeMovimentacao({
            id: 1,
            itemId: 101,
            tipo: 'ENTRADA',
            motivo: 'COMPRA',
            quantidade: 1,
            item: { ...makeMovimentacao().item, id: 101, codigo: 'COD-1' },
          }),
        ],
      });
      const user = userEvent.setup();
      const { queryClient } = renderTela();
      const invalidar = vi.spyOn(queryClient, 'invalidateQueries');
      await screen.findByText('KEYENCE BRASIL');
      await escolherCategoriaDaNota(user);
      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );
      await user.click(
        within(
          await screen.findByRole('dialog', { name: 'Confirmar importação' }),
        ).getByRole('button', { name: 'Importar' }),
      );

      expect(
        await screen.findByText('NF-e 199212 importada'),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole('link', { name: 'Ver histórico' }).length,
      ).toBeGreaterThan(0);
      const chaves = invalidar.mock.calls.map(c =>
        JSON.stringify(c[0]?.queryKey),
      );
      expect(chaves).toEqual(
        expect.arrayContaining([
          '["itens"]',
          '["movimentacoes"]',
          '["projetos"]',
        ]),
      );
      await user.click(screen.getByRole('button', { name: 'Ir para itens' }));
      expect(await screen.findByText('lista de itens')).toBeInTheDocument();
    });

    it('recusa de uma linha: destaca a linha com a mensagem do servidor e nada é dado como feito', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1), linha(2)]),
      );
      api.notasFiscaisApi.notasFiscaisControllerImportar.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'CODIGO_DE_ITEM_EM_USO',
          message: 'Linha 2: já existe um item com este código.',
          nItem: 2,
        }),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');
      await escolherCategoriaDaNota(user);
      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );
      await user.click(
        within(
          await screen.findByRole('dialog', { name: 'Confirmar importação' }),
        ).getByRole('button', { name: 'Importar' }),
      );

      const mensagem = await within(linhaDaTabela(2)).findByText(
        'Linha 2: já existe um item com este código.',
      );
      expect(mensagem).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByText(/importada$/)).not.toBeInTheDocument();
    });

    it('409 de nota já importada vira o banner (com quando e por quem) e desliga a confirmação', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1)]),
      );
      api.notasFiscaisApi.notasFiscaisControllerImportar.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'NOTA_FISCAL_JA_IMPORTADA',
          message: 'Esta NF-e já foi importada por bia.',
          em: '2026-10-21T10:00:00.000Z',
          por: 'bia',
        }),
      );
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('KEYENCE BRASIL');
      await escolherCategoriaDaNota(user);
      await user.click(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      );
      await user.click(
        within(
          await screen.findByRole('dialog', { name: 'Confirmar importação' }),
        ).getByRole('button', { name: 'Importar' }),
      );

      expect(
        await screen.findByText(/Esta nota já foi importada/),
      ).toBeInTheDocument();
      expect(screen.getByText(/por bia/)).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Confirmar importação' }),
      ).toBeDisabled();
    });
  });

  describe('no celular (até 768 px)', () => {
    const original = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = ((consulta: string) => ({
        matches: true,
        media: consulta,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = original;
    });

    it('a tabela vira um cartão por item, com os mesmos controles', async () => {
      api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(
        previaCom([linha(1), linha(2)]),
      );
      const user = userEvent.setup();

      renderTela();
      await screen.findByText('KEYENCE BRASIL');

      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.getAllByText('Quantidade a lançar')).toHaveLength(2);
      expect(
        screen.getByLabelText('Quantidade da linha 1'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('switch', { name: 'Importar COD-2' }));
      expect(
        screen.getAllByText(/1 item novo · .* · 1 ignorado/).length,
      ).toBeGreaterThan(0);
      await user.click(
        screen.getByRole('button', { name: 'Editar a linha 1' }),
      );
      const dialogo = await screen.findByRole('dialog', {
        name: 'Editar a linha 1',
      });
      expect(within(dialogo).getByLabelText(/^Código/)).toHaveValue('COD-1');
    });
  });
});
