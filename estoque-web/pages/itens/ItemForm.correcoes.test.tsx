import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, makeItem } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemForm } from './ItemForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerCreate: vi.fn(),
    itensControllerUpdate: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  unidadesApi: { unidadesControllerFindAll: vi.fn() },
  fabricantesApi: { fabricantesControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

function Where() {
  const { pathname, search } = useLocation();
  return <output aria-label="local">{`${pathname}${search}`}</output>;
}
const local = () => screen.getByLabelText('local').textContent;

const renderForm = (route: string) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/itens/novo" element={<ItemForm />} />
        <Route path="/itens/:id/editar" element={<ItemForm />} />
        <Route
          path="/itens"
          element={<Link to="/itens/novo">novo item</Link>}
        />
        <Route path="*" element={<span>outra tela</span>} />
      </Routes>
      <Where />
    </>,
    { route },
  );

const vazio = { itens: 0, movimentacoes: 0 };

describe('Cadastro do item: correções de uso', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'Eletrônica', ativo: true, usos: vazio },
    ]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'UN', ativo: true, usos: vazio },
    ]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
  });
  afterEach(() => {
    // @ts-expect-error the test removes what it installed
    delete Element.prototype.scrollIntoView;
  });

  describe('Cancelar', () => {
    it('opened directly, goes to the item list', async () => {
      const user = userEvent.setup();
      renderForm('/itens/1/editar');
      await screen.findByDisplayValue('RES-10K');

      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(local()).toBe('/itens');
    });

    it('goes back to the screen it came from', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <>
          <Routes>
            <Route
              path="/itens"
              element={<Link to="/itens/novo">novo item</Link>}
            />
            <Route path="/itens/novo" element={<ItemForm />} />
            <Route path="/relatorio" element={<span>relatório</span>} />
          </Routes>
          <Where />
        </>,
        { route: '/itens?projetoId=p1&page=2' },
      );
      await user.click(screen.getByRole('link', { name: 'novo item' }));
      await screen.findByRole('button', { name: 'Salvar item' });

      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(local()).toBe('/itens?projetoId=p1&page=2');
    });
  });

  describe('erro de validação', () => {
    it('scrolls to and focuses the first invalid field and announces its error', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      const codigo = screen.getByLabelText(/^Código/);
      await waitFor(() => expect(codigo).toHaveFocus());
      expect(codigo).toHaveAttribute('aria-invalid', 'true');
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
      expect(await screen.findByText('Informe o código.')).toHaveAttribute(
        'role',
        'alert',
      );
      expect(api.itensApi.itensControllerCreate).not.toHaveBeenCalled();
    });

    it('moves on to the next invalid field once the first is fixed', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');
      await user.click(screen.getByRole('button', { name: 'Salvar item' }));
      await user.type(screen.getByLabelText(/^Código/), 'RES-10K');

      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() =>
        expect(screen.getByLabelText(/^Descrição/)).toHaveFocus(),
      );
    });
  });

  describe('código que já existe', () => {
    it('keeps the message and takes the user to the code field, with the focus on it', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerCreate.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'CODIGO_DUPLICADO',
          message: 'Já existe um item com este código.',
        }),
      );
      renderForm('/itens/novo');
      await user.type(screen.getByLabelText(/^Código/), 'RES-10K');
      await user.type(screen.getByLabelText(/^Descrição/), 'Resistor');
      await user.click(screen.getByRole('combobox', { name: /^Unidade/ }));
      await user.click(await screen.findByRole('option', { name: 'UN' }));
      await user.click(screen.getByRole('combobox', { name: /^Categoria/ }));
      await user.click(
        await screen.findByRole('option', { name: 'Eletrônica' }),
      );
      // The focus is elsewhere when the answer comes back.
      (
        Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>
      ).mockClear();

      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      expect(
        await screen.findByText('Já existe um item com este código.'),
      ).toBeInTheDocument();
      const codigo = screen.getByLabelText(/^Código/);
      await waitFor(() => expect(codigo).toHaveFocus());
      expect(codigo).toHaveAttribute('aria-invalid', 'true');
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    });
  });

  describe('campos numéricos', () => {
    it('Estoque mínimo refuses letters, keeps every digit and refuses a decimal with a message (F-01)', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await user.type(screen.getByLabelText(/^Estoque mínimo/), 'ab1.2345x');

      expect(screen.getByLabelText(/^Estoque mínimo/)).toHaveValue('1.2345');
      await user.click(
        screen.getByRole('button', { name: /^Salvar|^Cadastrar/ }),
      );
      expect(
        await screen.findByText(
          /Informe um número inteiro, sem vírgula nem ponto/,
        ),
      ).toBeVisible();
    });

    it('Valor unitário refuses letters and signs, and keeps the digits typed (F-01)', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await user.type(screen.getByLabelText(/^Valor unitário/), 'R$ -12.345');

      expect(screen.getByLabelText(/^Valor unitário/)).toHaveValue('12.345');
    });

    it('selects the content on focus, so typing replaces it', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({ estoqueMinimo: 8 }),
      );
      renderForm('/itens/1/editar');
      const campo = (await screen.findByLabelText(
        /^Estoque mínimo/,
      )) as HTMLInputElement;
      await waitFor(() => expect(campo).toHaveValue('8'));
      const select = vi.spyOn(campo, 'select');

      act(() => campo.focus());
      expect(select).toHaveBeenCalled();
      campo.setSelectionRange(0, campo.value.length);
      await user.keyboard('3');

      expect(campo).toHaveValue('3');
    });
  });
});
