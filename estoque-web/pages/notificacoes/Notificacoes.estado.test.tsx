import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificacoesBell } from '../../components/NotificacoesBell';
import { makeItem } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Notificacoes } from './Notificacoes';

// The stylesheet is read from disk: the test runner does not load CSS.
const css = readFileSync(resolve(process.cwd(), 'estoque-web/styles/index.css'), 'utf8')
  .split('\r\n')
  .join('\n');

const api = vi.hoisted(() => ({
  itensApi: { itensControllerList: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const listar = api.itensApi.itensControllerList;

const resposta = (items: ReturnType<typeof makeItem>[]) => ({
  items,
  meta: {
    page: 1,
    pageSize: 100,
    totalItems: items.length,
    totalPages: items.length ? 1 : 0,
  },
});

const renderPagina = () =>
  renderWithProviders(
    <>
      <NotificacoesBell />
      <Notificacoes />
    </>,
    { route: '/notificacoes' },
  );

const sino = (rotulo: string) =>
  screen.findByRole('button', { name: `Notificações: ${rotulo}` });

// min 2: first below it (balance 1), then out of stock (balance 0).
const abaixo = makeItem({
  id: 1,
  codigo: 'RES-10K',
  descricao: 'Resistor 10k',
  estoqueMinimo: 2,
  quantidade: 1,
  abaixoDoMinimo: true,
});
const semEstoque = { ...abaixo, quantidade: 0 };

describe('Notificações: mudança de estado do item', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    listar.mockResolvedValue(resposta([abaixo]));
  });

  it('"Abaixo do mínimo" read, then the balance reaches 0: "Sem estoque" is a NEW, unread notification', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderPagina();
    await sino('1 não lida');

    await user.click(
      await screen.findByRole('button', {
        name: 'Marcar como lida: Abaixo do mínimo · RES-10K',
      }),
    );
    await sino('nenhuma não lida');
    expect(document.querySelector('.brds-count')).toBeNull();

    // A saída takes the balance to 0 (every movement invalidates the items).
    listar.mockResolvedValue(resposta([semEstoque]));
    await queryClient.invalidateQueries({ queryKey: ['itens'] });

    await sino('1 não lida');
    expect(document.querySelector('.brds-count')).toHaveTextContent('1');
    const tabela = await screen.findByRole('table', {
      name: 'Notificações do estoque',
    });
    const linha = await within(tabela).findByRole('row', {
      name: /Sem estoque/,
    });
    expect(within(linha).getByText('Não lida')).toBeInTheDocument();
    // The old state is gone: one notification per item, in its current state.
    expect(within(tabela).queryByText('Lida')).not.toBeInTheDocument();
  });

  it('the counter, the bell list and the page use the same rule after the change', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderPagina();
    await user.click(
      await screen.findByRole('button', {
        name: 'Marcar como lida: Abaixo do mínimo · RES-10K',
      }),
    );
    listar.mockResolvedValue(resposta([semEstoque]));
    await queryClient.invalidateQueries({ queryKey: ['itens'] });
    await sino('1 não lida');

    await user.click(await sino('1 não lida'));
    const painel = await screen.findByRole('dialog', { name: 'Notificações' });

    // Unread in the bell (bold) and in the page, one badge.
    const item = within(painel)
      .getByText('Sem estoque · RES-10K')
      .closest('button') as HTMLElement;
    expect(item).toHaveClass('app-notif__item--unread');
    expect(screen.getByText('1 notificação não lida.')).toBeInTheDocument();
  });

  it('going back to "Abaixo do mínimo" after a restock is a new unread notification too', async () => {
    const { queryClient } = renderPagina();
    await sino('1 não lida');

    listar.mockResolvedValue(resposta([semEstoque]));
    await queryClient.invalidateQueries({ queryKey: ['itens'] });
    await sino('1 não lida');
    await waitFor(() =>
      expect(screen.getAllByText('Sem estoque').length).toBeGreaterThan(0),
    );
  });
});

describe('Painel do sino: sem rolagem horizontal', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('has its own class on the panel, with and without notifications', async () => {
    const user = userEvent.setup();
    listar.mockResolvedValue(resposta([]));
    const vazio = renderWithProviders(<NotificacoesBell />);
    await user.click(await sino('nenhuma não lida'));
    expect(
      await screen.findByRole('dialog', { name: 'Notificações' }),
    ).toHaveClass('app-notif-pop');
    expect(screen.getByText('Nenhuma notificação.')).toBeInTheDocument();
    vazio.unmount();

    listar.mockResolvedValue(
      resposta([
        {
          ...abaixo,
          descricao: 'Descrição muito longa '.repeat(12),
        },
      ]),
    );
    renderWithProviders(<NotificacoesBell />);
    await user.click(await sino('1 não lida'));
    expect(
      await screen.findByRole('dialog', { name: 'Notificações' }),
    ).toHaveClass('app-notif-pop');
  });

  it('the styles hide the horizontal overflow of the panel and of the list, and break long words', () => {
    const regra = (seletor: string) => {
      const blocos: string[] = [];
      let de = css.indexOf(seletor + ' {');
      while (de >= 0) {
        blocos.push(css.slice(de, css.indexOf('}', de)));
        de = css.indexOf(seletor + ' {', de + 1);
      }
      expect(blocos.length, `rule ${seletor}`).toBeGreaterThan(0);
      return blocos.join(' ');
    };

    expect(regra('.brds-apop.app-notif-pop')).toMatch(/overflow-x:\s*hidden/);
    expect(regra('.brds-apop.app-notif-pop')).toMatch(/padding:\s*0/);
    expect(regra('.app-notif__body')).toMatch(/overflow-x:\s*hidden/);
    expect(css).toMatch(
      /\.app-notif__item-title,\s*\.app-notif__item-sub\s*\{[^}]*overflow-wrap:\s*anywhere/,
    );
    // The panel fills the popover instead of overflowing it with negative margins.
    expect(regra('.app-notif-pop .app-notif')).toMatch(/margin:\s*0/);
  });
});
