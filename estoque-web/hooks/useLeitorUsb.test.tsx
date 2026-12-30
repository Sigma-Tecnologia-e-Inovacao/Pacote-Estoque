import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLeitorUsb } from './useLeitorUsb';

function Tela({
  aoLer,
  ativo = true,
}: {
  aoLer: (t: string) => void;
  ativo?: boolean;
}) {
  useLeitorUsb(aoLer, ativo);
  return (
    <div>
      <input aria-label="campo" />
      <input aria-label="quantidade" data-leitor="sim" />
      <button>botão</button>
    </div>
  );
}

/** Como `digitar`, mas devolve o evento do Enter (para conferir o `preventDefault`). */
function digitarComEnter(alvo: Element, texto: string, intervalo: number) {
  for (const tecla of texto) {
    fireEvent.keyDown(alvo, { key: tecla });
    vi.advanceTimersByTime(intervalo);
  }
  const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  alvo.dispatchEvent(enter);
  return enter;
}

/** Digita o texto no alvo, esperando `intervalo` ms entre as teclas, e termina com Enter. */
function digitar(alvo: Element | Document, texto: string, intervalo: number) {
  for (const tecla of texto) {
    fireEvent.keyDown(alvo, { key: tecla });
    vi.advanceTimersByTime(intervalo);
  }
  fireEvent.keyDown(alvo, { key: 'Enter' });
}

describe('useLeitorUsb', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('entrega o texto lido em rajada com Enter, de qualquer lugar da página', () => {
    const aoLer = vi.fn();
    render(<Tela aoLer={aoLer} />);

    digitar(document.body, 'END:GAV-3', 5);
    digitar(document.body, 'ITM:77', 5);

    expect(aoLer).toHaveBeenNthCalledWith(1, 'END:GAV-3');
    expect(aoLer).toHaveBeenNthCalledWith(2, 'ITM:77');
  });

  it('digitação lenta de uma pessoa não conta como leitura', () => {
    const aoLer = vi.fn();
    render(<Tela aoLer={aoLer} />);

    digitar(document.body, 'END:GAV-3', 200);

    expect(aoLer).not.toHaveBeenCalled();
  });

  it('código que não é etiqueta, lido em rajada, também é entregue (para a tela avisar) e o Enter não vaza', () => {
    const aoLer = vi.fn();
    const { getByText } = render(<Tela aoLer={aoLer} />);
    const botao = getByText('botão');

    digitar(document.body, 'https://exemplo.com', 5);
    const enter = digitarComEnter(botao, '7891000100103', 5);

    expect(aoLer).toHaveBeenNthCalledWith(1, 'https://exemplo.com');
    expect(aoLer).toHaveBeenNthCalledWith(2, '7891000100103');
    expect(enter.defaultPrevented).toBe(true);
  });

  it('rajada curta sem prefixo (menos de 6 caracteres) não é leitura', () => {
    const aoLer = vi.fn();
    const { getByText } = render(<Tela aoLer={aoLer} />);

    const enter = digitarComEnter(getByText('botão'), '12345', 5);

    expect(aoLer).not.toHaveBeenCalled();
    expect(enter.defaultPrevented).toBe(false);
  });

  it('leitor em teclado US num Windows ABNT2: "ENDÇ", "ITMç" e "END;" valem como END:/ITM:', () => {
    const aoLer = vi.fn();
    render(<Tela aoLer={aoLer} />);

    digitar(document.body, 'ENDÇGAV-3', 5);
    digitar(document.body, 'itmç7', 5);
    digitar(document.body, 'END;A', 5);

    expect(aoLer.mock.calls.map(c => c[0])).toEqual(['ENDÇGAV-3', 'itmç7', 'END;A']);
  });

  it('dentro de um campo de texto livre não captura (a pessoa está escrevendo ali)', () => {
    const aoLer = vi.fn();
    const { getByLabelText } = render(<Tela aoLer={aoLer} />);

    digitar(getByLabelText('campo'), 'END:GAV-3', 5);
    digitar(getByLabelText('campo'), '7891000100103', 5);

    expect(aoLer).not.toHaveBeenCalled();
  });

  it('campo marcado com data-leitor="sim": a leitura vale e nenhuma tecla dela entra no campo', () => {
    const aoLer = vi.fn();
    const { getByLabelText } = render(<Tela aoLer={aoLer} />);
    const qtd = getByLabelText('quantidade');

    const teclas = [...'ITM:57'].map(tecla => {
      const ev = new KeyboardEvent('keydown', { key: tecla, bubbles: true, cancelable: true });
      qtd.dispatchEvent(ev);
      vi.advanceTimersByTime(5);
      return ev;
    });
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    qtd.dispatchEvent(enter);

    expect(aoLer).toHaveBeenCalledWith('ITM:57');
    expect(teclas.every(ev => ev.defaultPrevented)).toBe(true);
    expect(enter.defaultPrevented).toBe(true);
  });

  it('campo data-leitor: dígitos digitados pela pessoa entram normalmente', () => {
    const aoLer = vi.fn();
    const { getByLabelText } = render(<Tela aoLer={aoLer} />);
    const qtd = getByLabelText('quantidade');

    const ev = new KeyboardEvent('keydown', { key: '7', bubbles: true, cancelable: true });
    qtd.dispatchEvent(ev);
    vi.advanceTimersByTime(300);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    qtd.dispatchEvent(enter);

    expect(ev.defaultPrevented).toBe(false);
    expect(enter.defaultPrevented).toBe(false);
    expect(aoLer).not.toHaveBeenCalled();
  });

  it('desligado, não escuta', () => {
    const aoLer = vi.fn();
    render(<Tela aoLer={aoLer} ativo={false} />);

    digitar(document.body, 'END:GAV-3', 5);

    expect(aoLer).not.toHaveBeenCalled();
  });

  it('com o foco num botão, a leitura vale e o Enter não aciona o botão', () => {
    const aoLer = vi.fn();
    const { getByText } = render(<Tela aoLer={aoLer} />);
    const botao = getByText('botão');
    botao.focus();

    digitar(botao, 'ITM:5', 5);

    expect(aoLer).toHaveBeenCalledWith('ITM:5');
  });
});
