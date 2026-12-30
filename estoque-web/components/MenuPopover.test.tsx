import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MenuPopover } from './MenuPopover';
import type { ItemDeMenu } from './MenuPopover';

function Harness({ itens }: { itens: ItemDeMenu[] }) {
  const [ancora, setAncora] = useState<HTMLElement | null>(null);
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={event => {
          setAncora(event.currentTarget);
          setAberto(v => !v);
        }}
      >
        abrir
      </button>
      <button type="button">fora</button>
      <MenuPopover
        open={aberto}
        anchor={ancora}
        onClose={() => setAberto(false)}
        ariaLabel="Menu de teste"
        cabecalho={<span>Contexto do menu</span>}
        itens={itens}
      />
    </>
  );
}

const itens = (acoes: Record<string, () => void> = {}): ItemDeMenu[] => [
  { key: 'a', label: 'Primeira', onSelect: acoes.a ?? vi.fn() },
  {
    key: 'b',
    label: 'Segunda',
    descricao: 'Indisponível agora',
    desabilitado: true,
    onSelect: acoes.b ?? vi.fn(),
  },
  { key: 'c', label: 'Terceira', onSelect: acoes.c ?? vi.fn() },
  { key: 'd', label: 'Quarta', separador: true, onSelect: acoes.d ?? vi.fn() },
];

const abrir = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'abrir' }));
  await screen.findByRole('menu', { name: 'Menu de teste' });
  return user;
};

const opcao = (nome: string) =>
  screen.getByRole('menuitem', { name: new RegExp(`^${nome}`) });

describe('MenuPopover', () => {
  it('opens as a dialog with a menu inside, the context header and every option', async () => {
    render(<Harness itens={itens()} />);

    await abrir();

    expect(
      screen.getByRole('dialog', { name: 'Menu de teste' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Contexto do menu')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem')).toHaveLength(4);
  });

  it('moves the focus into the menu, on the first option', async () => {
    render(<Harness itens={itens()} />);

    await abrir();

    await vi.waitFor(() => expect(opcao('Primeira')).toHaveFocus());
  });

  it('ArrowDown and ArrowUp move between the options, wrapping around, and skip the disabled ones', async () => {
    render(<Harness itens={itens()} />);
    const user = await abrir();
    await vi.waitFor(() => expect(opcao('Primeira')).toHaveFocus());

    await user.keyboard('{ArrowDown}');
    expect(opcao('Terceira')).toHaveFocus(); // "Segunda" is skipped
    await user.keyboard('{ArrowDown}');
    expect(opcao('Quarta')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(opcao('Primeira')).toHaveFocus(); // wraps
    await user.keyboard('{ArrowUp}');
    expect(opcao('Quarta')).toHaveFocus(); // wraps backwards
    await user.keyboard('{ArrowUp}');
    expect(opcao('Terceira')).toHaveFocus();
  });

  it('Home and End jump to the first and the last enabled option', async () => {
    render(<Harness itens={itens()} />);
    const user = await abrir();
    await vi.waitFor(() => expect(opcao('Primeira')).toHaveFocus());

    await user.keyboard('{End}');
    expect(opcao('Quarta')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(opcao('Primeira')).toHaveFocus();
  });

  it('Enter chooses the focused option and closes the menu', async () => {
    const c = vi.fn();
    render(<Harness itens={itens({ c })} />);
    const user = await abrir();
    await vi.waitFor(() => expect(opcao('Primeira')).toHaveFocus());

    await user.keyboard('{ArrowDown}{Enter}');

    expect(c).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('Space chooses the focused option too', async () => {
    const a = vi.fn();
    render(<Harness itens={itens({ a })} />);
    const user = await abrir();
    await vi.waitFor(() => expect(opcao('Primeira')).toHaveFocus());

    await user.keyboard(' ');

    expect(a).toHaveBeenCalledTimes(1);
  });

  it('a click chooses the option, closes the menu and runs the action once', async () => {
    const d = vi.fn();
    render(<Harness itens={itens({ d })} />);
    const user = await abrir();

    await user.click(opcao('Quarta'));

    expect(d).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('a disabled option is marked, explains why and does nothing', async () => {
    const b = vi.fn();
    render(<Harness itens={itens({ b })} />);
    const user = await abrir();

    const desabilitada = opcao('Segunda');
    expect(desabilitada).toHaveAttribute('aria-disabled', 'true');
    expect(desabilitada).toHaveAttribute('title', 'Indisponível agora');
    await user.click(desabilitada);

    expect(b).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('Esc closes it', async () => {
    render(<Harness itens={itens()} />);
    const user = await abrir();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('a click outside closes it', async () => {
    render(<Harness itens={itens()} />);
    const user = await abrir();

    await user.click(screen.getByRole('button', { name: 'fora' }));

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('Tab leaves the menu and closes it', async () => {
    render(<Harness itens={itens()} />);
    const user = await abrir();

    await user.keyboard('{Tab}');

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('gives the focus back to the button that opened it', async () => {
    render(<Harness itens={itens()} />);
    const user = await abrir();

    await user.keyboard('{Escape}');

    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'abrir' })).toHaveFocus(),
    );
  });

  it('draws the icon and the description of an option', async () => {
    render(
      <Harness
        itens={[
          {
            key: 'x',
            label: 'Com ícone',
            descricao: 'Explicação',
            icone: <svg data-testid="icone" />,
            onSelect: vi.fn(),
          },
        ]}
      />,
    );

    await abrir();

    expect(screen.getByTestId('icone')).toBeInTheDocument();
    expect(screen.getByText('Explicação')).toBeInTheDocument();
  });

  it('stays inside the screen: it renders in a portal on the body, positioned by the design system', async () => {
    render(<Harness itens={itens()} />);

    await abrir();

    const dialogo = screen.getByRole('dialog', { name: 'Menu de teste' });
    expect(dialogo.parentElement).toBe(document.body);
    expect(dialogo).toHaveClass('brds-apop');
    expect(dialogo.style.top).toMatch(/px$/);
    expect(dialogo.style.left).toMatch(/px$/);
  });
});
