import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeitorDeCamera } from './LeitorDeCamera';

const zxing = vi.hoisted(() => ({
  parar: vi.fn(),
  decodeFromVideoDevice: vi.fn(),
}));

vi.mock('@zxing/browser', () => ({
  BrowserQRCodeReader: class {
    decodeFromVideoDevice = zxing.decodeFromVideoDevice;
  },
}));

type Retorno = (resultado: { getText: () => string } | undefined) => void;
let aoDecodificar: Retorno;

describe('LeitorDeCamera', () => {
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
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    });
    zxing.decodeFromVideoDevice.mockImplementation(async (_id, _video, callback: Retorno) => {
      aoDecodificar = callback;
      return { stop: zxing.parar };
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('entrega o texto de cada QR decodificado', async () => {
    const aoLer = vi.fn();
    render(<LeitorDeCamera aoLer={aoLer} onFechar={vi.fn()} />);
    await waitFor(() => expect(zxing.decodeFromVideoDevice).toHaveBeenCalled());

    aoDecodificar({ getText: () => 'ITM:7' });
    aoDecodificar({ getText: () => 'END:GAV-3' });

    expect(aoLer).toHaveBeenNthCalledWith(1, 'ITM:7');
    expect(aoLer).toHaveBeenNthCalledWith(2, 'END:GAV-3');
  });

  it('o mesmo QR ainda na frente da câmera não é lido várias vezes; depois da pausa, é', async () => {
    const aoLer = vi.fn();
    render(<LeitorDeCamera aoLer={aoLer} onFechar={vi.fn()} />);
    await waitFor(() => expect(zxing.decodeFromVideoDevice).toHaveBeenCalled());

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T10:00:00'));
    aoDecodificar({ getText: () => 'ITM:7' });
    vi.setSystemTime(new Date('2026-11-25T10:00:00.400'));
    aoDecodificar({ getText: () => 'ITM:7' });
    expect(aoLer).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date('2026-11-25T10:00:03'));
    aoDecodificar({ getText: () => 'ITM:7' });
    expect(aoLer).toHaveBeenCalledTimes(2);
  });

  it('quadro sem QR não faz nada', async () => {
    const aoLer = vi.fn();
    render(<LeitorDeCamera aoLer={aoLer} onFechar={vi.fn()} />);
    await waitFor(() => expect(zxing.decodeFromVideoDevice).toHaveBeenCalled());

    aoDecodificar(undefined);

    expect(aoLer).not.toHaveBeenCalled();
  });

  it('ao fechar, a câmera é desligada', async () => {
    const user = userEvent.setup();
    const onFechar = vi.fn();
    const { unmount } = render(<LeitorDeCamera aoLer={vi.fn()} onFechar={onFechar} />);
    await waitFor(() => expect(zxing.decodeFromVideoDevice).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onFechar).toHaveBeenCalled();
    unmount();

    expect(zxing.parar).toHaveBeenCalled();
  });

  it('câmera negada: explica em português e deixa fechar', async () => {
    zxing.decodeFromVideoDevice.mockRejectedValue(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    render(<LeitorDeCamera aoLer={vi.fn()} onFechar={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('A câmera foi bloqueada');
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeInTheDocument();
  });

  it('sem câmera (ou sem HTTPS): avisa e não tenta abrir', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    render(<LeitorDeCamera aoLer={vi.fn()} onFechar={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('HTTPS');
    expect(zxing.decodeFromVideoDevice).not.toHaveBeenCalled();
  });
});
