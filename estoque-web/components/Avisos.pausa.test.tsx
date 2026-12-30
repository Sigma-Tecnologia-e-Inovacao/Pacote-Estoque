import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUCESSO_VISIVEL_MS, useAvisos } from '../hooks/useAvisos';
import type { NovoAviso } from '../hooks/useAvisos';
import { AvisosProvider } from './Avisos';

function Disparador({ aviso }: { aviso: NovoAviso }) {
  const { avisar } = useAvisos();
  return (
    <button type="button" onClick={() => avisar(aviso)}>
      avisar
    </button>
  );
}

const renderAviso = (aviso: NovoAviso) =>
  render(
    <AvisosProvider>
      <Disparador aviso={aviso} />
    </AvisosProvider>,
  );

const avancar = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const disparar = () =>
  fireEvent.click(screen.getByRole('button', { name: 'avisar' }));

describe('Avisos: tempo para usar a ação', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays about 9 seconds (8 to 10), long enough to use its action', () => {
    renderAviso({
      tom: 'success',
      texto: 'Item cadastrado.',
      acao: { rotulo: 'Lançar entrada', aoClicar: () => undefined },
    });
    disparar();

    avancar(7900);
    expect(screen.getByText('Item cadastrado.')).toBeInTheDocument();

    avancar(SUCESSO_VISIVEL_MS);
    expect(screen.queryByText('Item cadastrado.')).not.toBeInTheDocument();
  });

  it('does not go away while the pointer is pressing it (between the press and the click)', () => {
    const aoClicar = vi.fn();
    renderAviso({
      tom: 'success',
      texto: 'Entrada registrada.',
      acao: { rotulo: 'Ver histórico', aoClicar },
    });
    disparar();
    const acao = screen.getByRole('button', { name: 'Ver histórico' });

    avancar(SUCESSO_VISIVEL_MS - 500);
    fireEvent.pointerDown(acao);
    // The time would be over, but it is pressed: it stays.
    avancar(5000);
    expect(screen.getByText('Entrada registrada.')).toBeInTheDocument();

    fireEvent.click(acao);
    expect(aoClicar).toHaveBeenCalledOnce();
    // Using the action closes it.
    expect(screen.queryByText('Entrada registrada.')).not.toBeInTheDocument();
  });

  it('pauses while the pointer is over it and starts counting again when it leaves', () => {
    renderAviso({ tom: 'success', texto: 'Salvo.' });
    disparar();
    const aviso = screen
      .getByText('Salvo.')
      .closest('.app-toast') as HTMLElement;

    fireEvent.mouseEnter(aviso);
    avancar(SUCESSO_VISIVEL_MS * 3);
    expect(screen.getByText('Salvo.')).toBeInTheDocument();

    fireEvent.mouseLeave(aviso);
    avancar(SUCESSO_VISIVEL_MS + 100);
    expect(screen.queryByText('Salvo.')).not.toBeInTheDocument();
  });

  it('pauses while something inside it has the focus', () => {
    renderAviso({
      tom: 'success',
      texto: 'Salvo.',
      acao: { rotulo: 'Ver histórico', aoClicar: () => undefined },
    });
    disparar();

    fireEvent.focus(screen.getByRole('button', { name: 'Ver histórico' }));
    avancar(SUCESSO_VISIVEL_MS * 2);

    expect(screen.getByText('Salvo.')).toBeInTheDocument();
  });

  it('keeps an error until it is closed by hand', () => {
    renderAviso({ tom: 'danger', texto: 'Falhou.' });
    disparar();

    avancar(SUCESSO_VISIVEL_MS * 5);

    expect(screen.getByText('Falhou.')).toBeInTheDocument();
  });
});

describe('Avisos: ação acessível por teclado', () => {
  it('the action is a real button: Tab reaches it and Enter uses it; the close button works too', async () => {
    const user = userEvent.setup();
    const aoClicar = vi.fn();
    renderAviso({
      tom: 'success',
      texto: 'Item cadastrado.',
      acao: { rotulo: 'Lançar entrada', aoClicar },
    });
    await user.click(screen.getByRole('button', { name: 'avisar' }));

    await user.tab();
    expect(
      screen.getByRole('button', { name: 'Lançar entrada' }),
    ).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(aoClicar).toHaveBeenCalledOnce();
    expect(screen.queryByText('Item cadastrado.')).not.toBeInTheDocument();
  });

  it('the close button is reachable and closes it', async () => {
    const user = userEvent.setup();
    renderAviso({ tom: 'warning', texto: 'Atenção.' });
    await user.click(screen.getByRole('button', { name: 'avisar' }));

    await user.click(screen.getByRole('button', { name: 'Dispensar aviso' }));

    expect(screen.queryByText('Atenção.')).not.toBeInTheDocument();
  });
});
