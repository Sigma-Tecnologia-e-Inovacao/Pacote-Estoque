import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AVISO_VISIVEL_MS,
  SUCESSO_VISIVEL_MS,
  useAvisos,
} from '../hooks/useAvisos';
import type { NovoAviso } from '../hooks/useAvisos';
import { AvisosProvider } from './Avisos';

function Disparador({ aviso, rotulo }: { aviso: NovoAviso; rotulo: string }) {
  const { avisar } = useAvisos();
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => avisar(aviso)}>
        {rotulo}
      </button>
      <button type="button" onClick={() => navigate('/outra')}>
        ir
      </button>
      <button type="button" onClick={() => navigate('/')}>
        voltar
      </button>
    </>
  );
}

const renderAvisos = (aviso: NovoAviso, rotulo = 'avisar') =>
  render(
    <AvisosProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={<Disparador aviso={aviso} rotulo={rotulo} />}
          />
          <Route
            path="/outra"
            element={<Disparador aviso={aviso} rotulo={rotulo} />}
          />
        </Routes>
      </MemoryRouter>
    </AvisosProvider>,
  );

const disparar = (rotulo = 'avisar') =>
  fireEvent.click(screen.getByRole('button', { name: rotulo }));

const avancar = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('Avisos (mensagens globais)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('the success time is between 8 and 10 seconds (time to use its action)', () => {
    expect(SUCESSO_VISIVEL_MS).toBeGreaterThanOrEqual(8000);
    expect(SUCESSO_VISIVEL_MS).toBeLessThanOrEqual(10000);
  });

  it('a success message shows up and goes away by itself', () => {
    renderAvisos({ tom: 'success', texto: 'Item RES-10K atualizado.' });

    disparar();
    expect(screen.getByText('Item RES-10K atualizado.')).toBeInTheDocument();

    avancar(SUCESSO_VISIVEL_MS - 100);
    expect(screen.getByText('Item RES-10K atualizado.')).toBeInTheDocument();

    avancar(200);
    expect(
      screen.queryByText('Item RES-10K atualizado.'),
    ).not.toBeInTheDocument();
  });

  it('can be closed by hand before that', () => {
    renderAvisos({ tom: 'success', texto: 'Salvo.' });
    disparar();

    fireEvent.click(screen.getByRole('button', { name: 'Dispensar aviso' }));

    expect(screen.queryByText('Salvo.')).not.toBeInTheDocument();
  });

  it('an info message also fades out by itself', () => {
    renderAvisos({ tom: 'info', texto: 'Nada a exportar.' });
    disparar();

    avancar(SUCESSO_VISIVEL_MS + 100);

    expect(screen.queryByText('Nada a exportar.')).not.toBeInTheDocument();
  });

  it('a danger message stays until it is closed', () => {
    renderAvisos({ tom: 'danger', texto: 'Algo deu errado.' });
    disparar();

    avancar(60_000);
    expect(screen.getByText('Algo deu errado.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Dispensar aviso' }));
    expect(screen.queryByText('Algo deu errado.')).not.toBeInTheDocument();
  });

  it('a warning goes away by itself, later than a success, and can be closed before that', () => {
    expect(AVISO_VISIVEL_MS).toBeGreaterThan(SUCESSO_VISIVEL_MS);
    renderAvisos({ tom: 'warning', texto: 'Atenção ao saldo.' });
    disparar();

    avancar(SUCESSO_VISIVEL_MS + 100);
    expect(screen.getByText('Atenção ao saldo.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Dispensar aviso' }),
    ).toBeInTheDocument();

    avancar(AVISO_VISIVEL_MS - SUCESSO_VISIVEL_MS);
    expect(screen.queryByText('Atenção ao saldo.')).not.toBeInTheDocument();

    disparar();
    fireEvent.click(screen.getByRole('button', { name: 'Dispensar aviso' }));
    expect(screen.queryByText('Atenção ao saldo.')).not.toBeInTheDocument();
  });

  it('a warning also pauses while the pointer is over it', () => {
    renderAvisos({ tom: 'warning', texto: 'Atenção ao saldo.' });
    disparar();
    const aviso = screen
      .getByText('Atenção ao saldo.')
      .closest('.app-toast') as HTMLElement;

    fireEvent.mouseEnter(aviso);
    avancar(AVISO_VISIVEL_MS * 3);
    expect(screen.getByText('Atenção ao saldo.')).toBeInTheDocument();

    fireEvent.mouseLeave(aviso);
    avancar(AVISO_VISIVEL_MS + 100);
    expect(screen.queryByText('Atenção ao saldo.')).not.toBeInTheDocument();
  });

  it('does not come back when the user navigates to other screens and returns', () => {
    renderAvisos({ tom: 'success', texto: 'Cadastrado.' });
    disparar();
    expect(screen.getByText('Cadastrado.')).toBeInTheDocument();
    avancar(SUCESSO_VISIVEL_MS + 100);
    expect(screen.queryByText('Cadastrado.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'ir' }));
    fireEvent.click(screen.getByRole('button', { name: 'voltar' }));

    expect(screen.queryByText('Cadastrado.')).not.toBeInTheDocument();
  });

  it('keeps showing across screens until its time is up (it lives outside the routes)', () => {
    renderAvisos({ tom: 'success', texto: 'Cadastrado.' });
    disparar();

    fireEvent.click(screen.getByRole('button', { name: 'ir' }));
    expect(screen.getByText('Cadastrado.')).toBeInTheDocument();

    avancar(SUCESSO_VISIVEL_MS + 100);
    expect(screen.queryByText('Cadastrado.')).not.toBeInTheDocument();
  });

  it('is announced to screen readers: a polite live region that holds the messages', () => {
    const { container } = renderAvisos({ tom: 'success', texto: 'Salvo.' });
    disparar();

    const regiao = container.querySelector('.app-toasts');
    expect(regiao).toHaveAttribute('aria-live', 'polite');
    expect(regiao).toContainElement(screen.getByText('Salvo.'));
    expect(screen.getByRole('status')).toHaveTextContent('Salvo.');
  });

  it('an error is announced as an alert', () => {
    renderAvisos({ tom: 'danger', texto: 'Falhou.' });
    disparar();

    expect(screen.getByRole('alert')).toHaveTextContent('Falhou.');
  });

  it('floats over the page (a fixed region outside the content), so it never pushes it down', () => {
    const { container } = renderAvisos({ tom: 'success', texto: 'Salvo.' });
    disparar();

    const regiao = container.querySelector('.app-toasts') as HTMLElement;
    // Rendered beside the routes, not inside any page.
    expect(regiao.parentElement).toBe(container);
    expect(screen.getByRole('button', { name: 'avisar' })).not.toContainElement(
      regiao,
    );
  });

  it('goes to the top layer (in front of any modal dialog) whenever a message appears', () => {
    const showPopover = vi.fn();
    const hidePopover = vi.fn();
    Object.assign(HTMLElement.prototype, { showPopover, hidePopover });
    try {
      const { container } = renderAvisos({ tom: 'success', texto: 'Salvo.' });
      showPopover.mockClear();
      disparar();

      expect(container.querySelector('.app-toasts')).toHaveAttribute(
        'popover',
        'manual',
      );
      expect(showPopover).toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
      Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
    }
  });

  it('shows the action button, runs it and closes the message', () => {
    const aoClicar = vi.fn();
    renderAvisos({
      tom: 'success',
      texto: 'Item cadastrado.',
      acao: { rotulo: 'Lançar entrada', aoClicar },
    });
    disparar();

    fireEvent.click(screen.getByRole('button', { name: 'Lançar entrada' }));

    expect(aoClicar).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Item cadastrado.')).not.toBeInTheDocument();
  });

  it('the same message again replaces the old one and restarts its time', () => {
    renderAvisos({ tom: 'success', texto: 'Salvo.' });
    disparar();
    avancar(SUCESSO_VISIVEL_MS - 1000);

    disparar();
    expect(screen.getAllByText('Salvo.')).toHaveLength(1);
    avancar(SUCESSO_VISIVEL_MS - 1000);
    expect(screen.getByText('Salvo.')).toBeInTheDocument();

    avancar(1500);
    expect(screen.queryByText('Salvo.')).not.toBeInTheDocument();
  });

  it('the time stands still while the pointer is over the message', () => {
    renderAvisos({ tom: 'success', texto: 'Salvo.' });
    disparar();
    const caixa = screen
      .getByText('Salvo.')
      .closest('.app-toast') as HTMLElement;

    fireEvent.mouseEnter(caixa);
    avancar(SUCESSO_VISIVEL_MS * 3);
    expect(screen.getByText('Salvo.')).toBeInTheDocument();

    fireEvent.mouseLeave(caixa);
    avancar(SUCESSO_VISIVEL_MS + 100);
    expect(screen.queryByText('Salvo.')).not.toBeInTheDocument();
  });

  it('useAvisos outside the provider is a programming error', () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() =>
      render(
        <MemoryRouter>
          <Disparador aviso={{ tom: 'info', texto: 'x' }} rotulo="x" />
        </MemoryRouter>,
      ),
    ).toThrow(/AvisosProvider/);
    erro.mockRestore();
  });
});
