import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem, makeMovimentacao } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { LancamentoForm } from './LancamentoForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: {
    projetosControllerFindAll: vi.fn(),
    projetoItensControllerListar: vi.fn(),
    projetoMovimentacoesControllerSaida: vi.fn(),
    projetoMovimentacoesControllerEntrada: vi.fn(),
  },
  usuariosApi: { usuariosControllerResponsaveis: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerEntrada: vi.fn(),
    movimentacoesControllerSaida: vi.fn(),
  },
}));
vi.mock('../api/client', () => api);

const projeto = (id: number, codigo: string, nome: string) => ({
  id,
  codigo,
  nome,
  responsavel: null,
  ativo: true,
});

/** As opções da lista de digitação (o campo Projeto), sem as de um <select> nativo da tela (como o Guardar em). */
const opcoesDaLista = () =>
  screen.queryAllByRole('option').filter(o => o.tagName !== 'OPTION');

const renderTela = (rota: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
      <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
    </Routes>,
    { route: rota },
  );

/** Types the código in the Projeto field and takes it with the keyboard only. */
const escolherProjetoPeloTeclado = async (
  user: ReturnType<typeof userEvent.setup>,
  texto: string,
) => {
  const campo = screen.getByRole('combobox', { name: /^Projeto/ });
  await user.click(campo);
  await user.type(campo, texto);
  await user.keyboard('{ArrowDown}{Enter}');
  return campo;
};

describe('Lançamentos com projeto', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([
      projeto(1, 'QA-P1', 'Projeto QA 1'),
      projeto(2, 'QA-P2', 'Projeto QA 2'),
    ]);
    // QA-I2: 3 UN in the main stock, 4 UN in QA-P1.
    api.projetosApi.projetoItensControllerListar.mockResolvedValue([
      {
        item: makeItem({ quantidade: 3, unidade: 'UN' }),
        quantidadeNoProjeto: 4,
        valorTotalNoProjeto: null,
      },
    ]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 3, unidade: 'UN' }),
    );
    api.projetosApi.projetoMovimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ tipo: 'SAIDA' }),
    );
    api.movimentacoesApi.movimentacoesControllerEntrada.mockResolvedValue(
      makeMovimentacao({ tipo: 'ENTRADA' }),
    );
    api.movimentacoesApi.movimentacoesControllerSaida.mockResolvedValue(
      makeMovimentacao({ tipo: 'SAIDA' }),
    );
  });

  describe('Saída com projeto selecionado', () => {
    it('o limite é o estoque do item no projeto, e a mensagem cita o projeto', async () => {
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await screen.findByText('RES-10K');
      await escolherProjetoPeloTeclado(user, 'QA-P1');
      const quantidade = screen.getByLabelText(/^Quantidade/);
      await screen.findByText(/Neste projeto: 4 UN\./);

      await user.clear(quantidade);
      await user.type(quantidade, '5');

      expect(
        await screen.findByText(
          'Saldo insuficiente no projeto QA-P1: disponível 4 UN.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Registrar saída' }),
      ).toBeDisabled();

      // 4 is above the main stock (3) but within the projeto: it is allowed.
      await user.clear(quantidade);
      await user.type(quantidade, '4');
      expect(
        screen.queryByText(/Saldo insuficiente no projeto/),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Registrar saída' }),
      ).toBeEnabled();
    });

    it('registra pela saída do projeto (só o estoque do projeto muda), sem usar a saída geral', async () => {
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await screen.findByText('RES-10K');
      await escolherProjetoPeloTeclado(user, 'QA-P1');
      const quantidade = screen.getByLabelText(/^Quantidade/);
      await user.clear(quantidade);
      await user.type(quantidade, '4');

      await user.click(screen.getByRole('button', { name: 'Registrar saída' }));

      await waitFor(() =>
        expect(
          api.projetosApi.projetoMovimentacoesControllerSaida,
        ).toHaveBeenCalledTimes(1),
      );
      expect(
        api.projetosApi.projetoMovimentacoesControllerSaida.mock.calls[0][0],
      ).toMatchObject({
        projetoId: 1,
        itemId: 1,
        saidaDoProjetoDto: { quantidade: 4, motivo: 'CONSUMO' },
      });
      expect(
        api.movimentacoesApi.movimentacoesControllerSaida,
      ).not.toHaveBeenCalled();
    });

    it('"Devolver ao estoque" só existe com projeto e vai como o motivo da devolução', async () => {
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await screen.findByText('RES-10K');
      expect(
        screen.queryByRole('radio', { name: 'Devolver ao estoque' }),
      ).not.toBeInTheDocument();

      await escolherProjetoPeloTeclado(user, 'QA-P1');
      await user.click(
        screen.getByRole('radio', { name: 'Devolver ao estoque' }),
      );
      const quantidade = screen.getByLabelText(/^Quantidade/);
      await user.clear(quantidade);
      await user.type(quantidade, '2');
      await user.click(screen.getByRole('button', { name: 'Registrar saída' }));

      await waitFor(() =>
        expect(
          api.projetosApi.projetoMovimentacoesControllerSaida,
        ).toHaveBeenCalledTimes(1),
      );
      expect(
        api.projetosApi.projetoMovimentacoesControllerSaida.mock.calls[0][0]
          .saidaDoProjetoDto,
      ).toMatchObject({ quantidade: 2, motivo: 'DEVOLUCAO_AO_ESTOQUE' });
    });

    it('sem projeto nada muda: o limite é o saldo principal e a saída é a geral', async () => {
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await screen.findByText('RES-10K');
      const quantidade = screen.getByLabelText(/^Quantidade/);

      await user.clear(quantidade);
      await user.type(quantidade, '4');
      expect(
        await screen.findByText('Saldo insuficiente: disponível 3 UN.'),
      ).toBeInTheDocument();

      await user.clear(quantidade);
      await user.type(quantidade, '3');
      await user.click(screen.getByRole('button', { name: 'Registrar saída' }));

      await waitFor(() =>
        expect(
          api.movimentacoesApi.movimentacoesControllerSaida,
        ).toHaveBeenCalledTimes(1),
      );
      expect(
        api.projetosApi.projetoMovimentacoesControllerSaida,
      ).not.toHaveBeenCalled();
    });

    it('avisa quando o item não está vinculado ao projeto e não deixa registrar', async () => {
      api.projetosApi.projetoItensControllerListar.mockResolvedValue([]);
      const user = userEvent.setup();
      renderTela('/saida?itemId=1');
      await screen.findByText('RES-10K');
      await escolherProjetoPeloTeclado(user, 'QA-P1');

      expect(
        await screen.findByText(/não está vinculado ao projeto QA-P1/),
      ).toBeInTheDocument();
      const quantidade = screen.getByLabelText(/^Quantidade/);
      await user.clear(quantidade);
      await user.type(quantidade, '1');
      expect(
        screen.getByRole('button', { name: 'Registrar saída' }),
      ).toBeDisabled();
    });
  });

  describe('Campo Projeto pelo teclado (Entrada)', () => {
    it('com o código de um projeto existente, não oferece "Criar" e ArrowDown + Enter o seleciona', async () => {
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await screen.findByText('RES-10K');
      const campo = screen.getByRole('combobox', { name: /^Projeto/ });
      await user.click(campo);
      await user.type(campo, 'QA-P1');

      // It exists: the list has only it, with no "Criar".
      expect(opcoesDaLista()).toHaveLength(1);
      expect(screen.queryByText(/Criar/)).not.toBeInTheDocument();

      await user.keyboard('{ArrowDown}{Enter}');
      expect(campo).toHaveValue('QA-P1 — Projeto QA 1');

      const quantidade = screen.getByLabelText(/^Quantidade/);
      await user.clear(quantidade);
      await user.type(quantidade, '1');
      await user.click(
        screen.getByRole('button', { name: 'Registrar entrada' }),
      );
      await waitFor(() =>
        expect(
          api.movimentacoesApi.movimentacoesControllerEntrada,
        ).toHaveBeenCalledTimes(1),
      );
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada.mock.calls[0][0]
          .createEntradaDto,
      ).toMatchObject({ projetoId: 1, quantidade: 1 });
    });

    it('o código digitado por inteiro vem primeiro e destacado: só o Enter já o escolhe', async () => {
      api.projetosApi.projetosControllerFindAll.mockResolvedValue([
        projeto(10, 'QA-P10', 'Projeto QA 10'),
        projeto(1, 'QA-P1', 'Projeto QA 1'),
      ]);
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await screen.findByText('RES-10K');
      const campo = screen.getByRole('combobox', { name: /^Projeto/ });
      await user.click(campo);
      await user.type(campo, 'QA-P1');

      const opcoes = opcoesDaLista();
      expect(opcoes[0]).toHaveTextContent('QA-P1 — Projeto QA 1');
      expect(opcoes[1]).toHaveTextContent('QA-P10 — Projeto QA 10');
      expect(screen.queryByText(/Criar/)).not.toBeInTheDocument();
      expect(campo).toHaveAttribute('aria-activedescendant', opcoes[0].id);

      await user.keyboard('{Enter}');
      expect(campo).toHaveValue('QA-P1 — Projeto QA 1');
    });

    it('um código que não existe continua oferecendo "Criar", por último', async () => {
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await screen.findByText('RES-10K');
      const campo = screen.getByRole('combobox', { name: /^Projeto/ });
      await user.click(campo);
      await user.type(campo, 'QA-P');
      await user.type(campo, '9');

      expect(opcoesDaLista()).toHaveLength(1);
      expect(opcoesDaLista()[0]).toHaveTextContent(/Criar “QA-P9”/);
    });

    it('com projeto a entrada aloca: o limite é o estoque principal e mostra os dois saldos', async () => {
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await screen.findByText('RES-10K');
      await escolherProjetoPeloTeclado(user, 'QA-P1');
      const quantidade = screen.getByLabelText(/^Quantidade/);
      await screen.findByText(/Neste projeto: 4 UN./);
      expect(screen.getByText('Estoque principal')).toBeInTheDocument();
      expect(screen.getByText('No projeto')).toBeInTheDocument();

      await user.clear(quantidade);
      await user.type(quantidade, '4');

      expect(
        await screen.findByText(
          'Estoque principal insuficiente para alocar: disponível 3 UN.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Registrar entrada' }),
      ).toBeDisabled();

      await user.clear(quantidade);
      await user.type(quantidade, '3');
      expect(
        screen.getByRole('button', { name: 'Registrar entrada' }),
      ).toBeEnabled();
    });

    it('a diferença entre maiúsculas e minúsculas não faz aparecer o "Criar"', async () => {
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await screen.findByText('RES-10K');
      const campo = await escolherProjetoPeloTeclado(user, 'qa-p1');

      expect(campo).toHaveValue('QA-P1 — Projeto QA 1');
    });

    it('Escape fecha a lista sem mudar o valor', async () => {
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await screen.findByText('RES-10K');
      const campo = await escolherProjetoPeloTeclado(user, 'QA-P1');
      await user.click(campo);
      await user.type(campo, '0');

      await user.keyboard('{Escape}');

      expect(campo).toHaveValue('QA-P1 — Projeto QA 1');
      expect(campo).toHaveAttribute('aria-expanded', 'false');
    });

    it('texto solto no campo Projeto não envia a entrada: mostra o erro', async () => {
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await screen.findByText('RES-10K');
      const quantidade = screen.getByLabelText(/^Quantidade/);
      await user.clear(quantidade);
      await user.type(quantidade, '1');
      const campo = screen.getByRole('combobox', { name: /^Projeto/ });
      await user.click(campo);
      // Nothing matches and the field cannot create here without confirming: leave it with Tab.
      await user.type(campo, 'XYZ');
      await user.keyboard('{Escape}');
      await user.tab();

      await user.click(
        screen.getByRole('button', { name: 'Registrar entrada' }),
      );

      expect(
        await screen.findByText(/“XYZ” não é um projeto cadastrado/),
      ).toBeInTheDocument();
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada,
      ).not.toHaveBeenCalled();
    });

    it('Enter com texto solto e nada destacado não envia o formulário: mostra o erro do campo', async () => {
      // The Responsável field cannot create: text that matches nobody leaves nothing highlighted.
      const user = userEvent.setup();
      renderTela('/entrada?itemId=1');
      await screen.findByText('RES-10K');
      const quantidade = screen.getByLabelText(/^Quantidade/);
      await user.clear(quantidade);
      await user.type(quantidade, '1');
      const campo = screen.getByRole('combobox', { name: /^Responsável/ });
      await user.click(campo);
      await user.type(campo, 'Zzz');

      await user.keyboard('{Enter}');

      expect(
        await screen.findByText(/O usuário “Zzz” não existe ou está inativo/),
      ).toBeInTheDocument();
      expect(
        api.movimentacoesApi.movimentacoesControllerEntrada,
      ).not.toHaveBeenCalled();
    });
  });
});
