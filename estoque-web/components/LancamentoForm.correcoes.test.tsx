import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, makeItem } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { LancamentoForm } from './LancamentoForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerList: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  usuariosApi: { usuariosControllerResponsaveis: vi.fn() },
  movimentacoesApi: {
    movimentacoesControllerEntrada: vi.fn(),
    movimentacoesControllerSaida: vi.fn(),
  },
}));
vi.mock('../api/client', () => api);

function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="local">{`${pathname}${search}`}</output>;
}
const local = () => screen.getByLabelText('local').textContent;

const renderLancamento = (tipo: 'ENTRADA' | 'SAIDA', route?: string) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/entrada" element={<LancamentoForm tipo="ENTRADA" />} />
        <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
        <Route path="/itens" element={<span>lista de itens</span>} />
        <Route path="/outra" element={<span>outra tela</span>} />
      </Routes>
      <Where />
    </>,
    {
      route:
        route ?? (tipo === 'ENTRADA' ? '/entrada?itemId=1' : '/saida?itemId=1'),
    },
  );

const botao = (tipo: 'ENTRADA' | 'SAIDA') =>
  screen.getByRole('button', {
    name: tipo === 'ENTRADA' ? 'Registrar entrada' : 'Registrar saída',
  });

const registrarComQuantidade = async (
  user: ReturnType<typeof userEvent.setup>,
  tipo: 'ENTRADA' | 'SAIDA',
  quantidade: string,
) => {
  await screen.findByText('RES-10K');
  const campo = screen.getByLabelText(/^Quantidade/);
  await user.clear(campo);
  await user.type(campo, quantidade);
  await user.click(botao(tipo));
};

describe('Lançamentos: erro do servidor junto do botão', () => {
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = scrollIntoView;
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ np: '12345', quantidade: 0, unidade: 'UN' }),
    );
  });
  afterEach(() => {
    // @ts-expect-error the test removes what it installed
    delete Element.prototype.scrollIntoView;
  });

  it('entrada: the 409 of an item with NP shows next to the button, scrolls to it and takes the focus', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada.mockRejectedValue(
      httpError(409, {
        statusCode: 409,
        error: 'ITEM_UNIDADE_UNICA',
        message: 'Item com patrimônio (NP) é unidade única.',
      }),
    );
    renderLancamento('ENTRADA');

    await registrarComQuantidade(user, 'ENTRADA', '15');

    const mensagem = await screen.findByText(
      /unidade única: o saldo não pode passar de 1/,
    );
    const ancora = mensagem.closest('.app-error-anchor') as HTMLElement;
    expect(ancora).not.toBeNull();
    expect(ancora).toHaveAttribute('aria-live', 'assertive');
    // Right before the buttons (the same block as "Registrar entrada").
    expect(ancora.nextElementSibling).toHaveClass('app-actions');
    expect(ancora.nextElementSibling).toContainElement(botao('ENTRADA'));
    await waitFor(() => expect(ancora).toHaveFocus());
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it('entrada: keeps what the person typed', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada.mockRejectedValue(
      httpError(409, { error: 'ITEM_UNIDADE_UNICA', message: 'x' }),
    );
    renderLancamento('ENTRADA');
    await screen.findByText('RES-10K');
    await user.type(screen.getByLabelText(/^Documento/), 'NF 123');
    await user.type(screen.getByLabelText(/^Observação/), 'conferido');

    await registrarComQuantidade(user, 'ENTRADA', '15');

    await screen.findByText(/o saldo não pode passar de 1/);
    expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('15');
    expect(screen.getByLabelText(/^Documento/)).toHaveValue('NF 123');
    expect(screen.getByLabelText(/^Observação/)).toHaveValue('conferido');
  });

  it('saída: a refusal for lack of balance shows next to the button too', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 5, unidade: 'UN' }),
    );
    api.movimentacoesApi.movimentacoesControllerSaida.mockRejectedValue(
      httpError(409, {
        statusCode: 409,
        error: 'SALDO_INSUFICIENTE',
        message: 'Saldo insuficiente.',
        saldoAtualQuantidade: 2,
        saldoAtualVolume: 0,
        quantidadeSolicitada: 4,
        volumeSolicitado: 0,
      }),
    );
    renderLancamento('SAIDA');

    await registrarComQuantidade(user, 'SAIDA', '4');

    const ancora = (await waitFor(() => {
      const el = document.querySelector('.app-error-anchor');
      expect(el?.textContent).toMatch(/Saldo insuficiente/);
      return el;
    })) as HTMLElement;
    expect(ancora.nextElementSibling).toHaveClass('app-actions');
    await waitFor(() => expect(ancora).toHaveFocus());
    expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('4');
  });

  it('a generic error and a network failure show there as well, with the same focus', async () => {
    const user = userEvent.setup();
    api.movimentacoesApi.movimentacoesControllerEntrada.mockRejectedValueOnce(
      httpError(500, { statusCode: 500, message: 'Erro interno.' }),
    );
    renderLancamento('ENTRADA');
    await registrarComQuantidade(user, 'ENTRADA', '1');

    const ancora = (await waitFor(() => {
      const el = document.querySelector('.app-error-anchor');
      expect(el?.textContent).toMatch(/Erro interno|concluir a operação/);
      return el;
    })) as HTMLElement;
    await waitFor(() => expect(ancora).toHaveFocus());

    api.movimentacoesApi.movimentacoesControllerEntrada.mockRejectedValueOnce(
      new TypeError('Failed to fetch'),
    );
    await user.click(botao('ENTRADA'));

    expect(
      await screen.findByText(
        /Confira o histórico antes de repetir o lançamento/,
      ),
    ).toBeInTheDocument();
    expect(
      screen
        .getByText(/Confira o histórico antes de repetir/)
        .closest('.app-error-anchor'),
    ).not.toBeNull();
  });

  it('without an error the area is empty (nothing to take the focus or the space)', async () => {
    renderLancamento('ENTRADA');
    await screen.findByText('RES-10K');

    const ancora = document.querySelector('.app-error-anchor') as HTMLElement;
    expect(ancora).toBeEmptyDOMElement();
  });
});

describe('Lançamentos: Cancelar volta para a tela de origem', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 5 }),
    );
  });

  it('opened directly, goes to the item list', async () => {
    const user = userEvent.setup();
    renderLancamento('SAIDA');
    await screen.findByText('RES-10K');

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(local()).toBe('/itens');
  });

  it('opened from another screen, goes back to it (with its filters)', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Routes>
          <Route
            path="/itens"
            element={<Link to="/saida?itemId=1">abrir saída</Link>}
          />
          <Route path="/saida" element={<LancamentoForm tipo="SAIDA" />} />
        </Routes>
        <Where />
      </>,
      { route: '/itens?projetoId=p1' },
    );
    await user.click(screen.getByRole('link', { name: 'abrir saída' }));
    await screen.findByText('RES-10K');

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(local()).toBe('/itens?projetoId=p1');
  });
});

describe('Lançamentos: campos de quantidade', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({
      items: [],
      meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
  });

  it('refuses letters while typing, in Quantidade and in Volume', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ unidade: 'm', quantidade: 5 }),
    );
    renderLancamento('SAIDA');
    await screen.findByText('RES-10K');

    await user.type(screen.getByLabelText(/^Quantidade/), 'abc2x');
    await user.type(screen.getByRole('textbox', { name: /^Volume/ }), 'v1q');

    expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('2');
    expect(screen.getByRole('textbox', { name: /^Volume/ })).toHaveValue('1');
  });

  it('a unit that is not whole (m) also takes only whole numbers: keeps what was typed and refuses with a message (F-01)', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ unidade: 'm', quantidade: 50 }),
    );
    renderLancamento('SAIDA');
    await screen.findByText('RES-10K');

    await user.type(screen.getByLabelText(/^Quantidade/), '1,2345');

    expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('1,2345');
    expect(
      screen.getByText(/Informe um número inteiro, sem vírgula nem ponto/),
    ).toBeVisible();
  });

  it('a unit counted in whole numbers (UN) refuses a separator with a message, without rewriting it (F-01)', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ unidade: 'UN', quantidade: 50 }),
    );
    renderLancamento('SAIDA');
    await screen.findByText('RES-10K');

    await user.type(screen.getByLabelText(/^Quantidade/), '1,5');

    expect(screen.getByLabelText(/^Quantidade/)).toHaveValue('1,5');
    expect(
      screen.getByText(/Informe um número inteiro, sem vírgula nem ponto/),
    ).toBeVisible();
    expect(screen.getByLabelText(/^Quantidade/)).toHaveAttribute(
      'inputmode',
      'numeric',
    );
  });

  it('item with NP: the suggested 1 is selected on focus, so typing replaces it', async () => {
    const user = userEvent.setup();
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ np: '12345', quantidade: 0, unidade: 'UN' }),
    );
    renderLancamento('ENTRADA');
    await screen.findByText('RES-10K');
    const campo = screen.getByLabelText(/^Quantidade/) as HTMLInputElement;
    await waitFor(() => expect(campo).toHaveValue('1'));
    const select = vi.spyOn(campo, 'select');

    act(() => campo.focus());
    expect(select).toHaveBeenCalled();
    campo.setSelectionRange(0, campo.value.length);
    await user.keyboard('7');

    expect(campo).toHaveValue('7');
  });
});

describe('Lançamentos: erro de validação leva ao primeiro campo inválido', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerResponsaveis.mockResolvedValue([]);
    api.itensApi.itensControllerFindById.mockResolvedValue(
      makeItem({ quantidade: 5 }),
    );
  });
  afterEach(() => {
    // @ts-expect-error the test removes what it installed
    delete Element.prototype.scrollIntoView;
  });

  it('scrolls to and focuses the first field with an error, which the server never sees', async () => {
    const user = userEvent.setup();
    renderLancamento('ENTRADA');
    await screen.findByText('RES-10K');

    await user.click(botao('ENTRADA'));

    const campo = screen.getByLabelText(/^Quantidade/);
    await waitFor(() => expect(campo).toHaveFocus());
    expect(campo).toHaveAttribute('aria-invalid', 'true');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    // The error text is a role="alert": announced by a screen reader.
    expect(
      await screen.findByText('Informe uma quantidade maior que zero.'),
    ).toHaveAttribute('role', 'alert');
    expect(
      api.movimentacoesApi.movimentacoesControllerEntrada,
    ).not.toHaveBeenCalled();
  });
});
