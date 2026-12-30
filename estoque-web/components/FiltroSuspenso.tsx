import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Segmented } from 'br-inova-design-system';
import { AppIcon } from './AppIcon';
import { useMediaQuery } from '../hooks/useMediaQuery';

interface Opcao {
  value: string;
  label: string;
}

/**
 * Filtro de poucas opções. No desktop é o `Segmented` do design system, sem mudança. No celular
 * (até 639px) vira um botão "Rótulo: opção atual" que abre uma lista (listbox: setas, Home, End,
 * Enter/Espaço escolhem, Esc e tocar fora fecham). Fechar devolve o foco ao botão.
 * Mesma API do `Segmented` mais o `rotulo` do botão.
 */
export function FiltroSuspenso({
  options,
  value,
  onChange,
  ariaLabel,
  rotulo,
}: {
  options: Opcao[];
  value: string;
  onChange: (valor: string) => void;
  ariaLabel: string;
  rotulo: string;
}) {
  const celular = useMediaQuery('(max-width: 639px)');
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const itens = useRef<Array<HTMLLIElement | null>>([]);
  const idLista = useId();

  function fechar(devolverFoco: boolean) {
    setAberto(false);
    if (devolverFoco) botao.current?.focus();
  }

  // Aberta: o foco vai para a opção atual.
  useEffect(() => {
    if (!aberto) return;
    const indice = Math.max(0, options.findIndex(opcao => opcao.value === value));
    itens.current[indice]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (evento: PointerEvent) => {
      if (!raiz.current?.contains(evento.target as Node)) setAberto(false);
    };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [aberto]);

  if (!celular) {
    return <Segmented ariaLabel={ariaLabel} options={options} value={value} onChange={onChange} />;
  }

  const atual = options.find(opcao => opcao.value === value) ?? options[0];

  function escolher(valor: string) {
    onChange(valor);
    fechar(true);
  }

  function aoTeclar(evento: KeyboardEvent<HTMLLIElement>, indice: number) {
    const ir = (proximo: number) => {
      evento.preventDefault();
      itens.current[(proximo + options.length) % options.length]?.focus();
    };
    if (evento.key === 'ArrowDown') ir(indice + 1);
    else if (evento.key === 'ArrowUp') ir(indice - 1);
    else if (evento.key === 'Home') ir(0);
    else if (evento.key === 'End') ir(options.length - 1);
    else if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      escolher(options[indice].value);
    } else if (evento.key === 'Escape') {
      evento.preventDefault();
      fechar(true);
    } else if (evento.key === 'Tab') fechar(false);
  }

  return (
    <div ref={raiz} className="app-filtro">
      <button
        ref={botao}
        type="button"
        className="app-filtro__botao"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={aberto ? idLista : undefined}
        onClick={() => setAberto(anterior => !anterior)}
        onKeyDown={evento => {
          if (evento.key === 'Escape' && aberto) fechar(true);
        }}
      >
        <span>
          {rotulo}: {atual?.label}
        </span>
        <AppIcon name="chevron-down" size={16} />
      </button>
      {aberto && (
        <ul id={idLista} role="listbox" aria-label={ariaLabel} className="app-filtro__lista">
          {options.map((opcao, indice) => (
            <li
              key={opcao.value}
              ref={elemento => {
                itens.current[indice] = elemento;
              }}
              role="option"
              aria-selected={opcao.value === value}
              tabIndex={-1}
              className={'app-filtro__opcao' + (opcao.value === value ? ' app-filtro__opcao--on' : '')}
              onClick={() => escolher(opcao.value)}
              onKeyDown={evento => aoTeclar(evento, indice)}
            >
              {opcao.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
