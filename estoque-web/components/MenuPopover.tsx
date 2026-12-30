import { useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { AnchoredPopover } from 'br-inova-design-system';

export interface ItemDeMenu {
  key: string;
  label: string;
  /** Second line, smaller (what the action does, or why it is unavailable). */
  descricao?: string;
  icone?: ReactNode;
  /** Shown but not usable (e.g. a baixado item cannot take an entrada). */
  desabilitado?: boolean;
  /** Destructive action (red). */
  perigo?: boolean;
  /** A thin line above this item. */
  separador?: boolean;
  onSelect: () => void;
}

interface Props {
  open: boolean;
  anchor: HTMLElement | null;
  /** Viewport x of the click, to open next to the pointer. */
  anchorX?: number;
  onClose: () => void;
  ariaLabel: string;
  /** Short context above the options (who or what the menu is about). */
  cabecalho?: ReactNode;
  itens: ItemDeMenu[];
}

const ITENS = '[role="menuitem"]:not([aria-disabled="true"])';

/**
 * A menu opened next to an element: one click per option, closing on a click
 * outside, on Esc and on choosing. It always stays inside the screen (the
 * design system `AnchoredPopover` repositions it near the borders). With the
 * keyboard: the arrows, Home and End move between the options, Enter and
 * Space choose, Tab leaves the menu (and closes it).
 */
export function MenuPopover({
  open,
  anchor,
  anchorX,
  onClose,
  ariaLabel,
  cabecalho,
  itens,
}: Props) {
  const lista = useRef<HTMLDivElement>(null);

  const aoTeclar = (event: KeyboardEvent<HTMLDivElement>) => {
    const opcoes = Array.from(
      lista.current?.querySelectorAll<HTMLElement>(ITENS) ?? [],
    );
    const atual = opcoes.indexOf(document.activeElement as HTMLElement);
    const ir = (indice: number) => {
      event.preventDefault();
      opcoes[(indice + opcoes.length) % opcoes.length]?.focus();
    };
    if (event.key === 'ArrowDown') ir(atual + 1);
    else if (event.key === 'ArrowUp') ir(atual < 0 ? -1 : atual - 1);
    else if (event.key === 'Home') ir(0);
    else if (event.key === 'End') ir(opcoes.length - 1);
    else if (event.key === 'Tab') onClose();
  };

  return (
    <AnchoredPopover
      open={open}
      anchor={anchor}
      anchorX={anchorX}
      onClose={onClose}
      ariaLabel={ariaLabel}
      className="app-menu-pop"
    >
      {cabecalho && <div className="app-menu__head">{cabecalho}</div>}
      <div
        ref={lista}
        role="menu"
        aria-label={ariaLabel}
        className="app-menu"
        onKeyDown={aoTeclar}
      >
        {itens.map(item => (
          <button
            key={item.key}
            type="button"
            role="menuitem"
            aria-disabled={item.desabilitado || undefined}
            title={item.desabilitado ? item.descricao : undefined}
            className={`app-menu__item${
              item.separador ? ' app-menu__item--separated' : ''
            }${item.perigo ? ' app-menu__item--danger' : ''}`}
            onClick={() => {
              if (item.desabilitado) return;
              onClose();
              item.onSelect();
            }}
          >
            {item.icone && (
              <span className="app-menu__icon" aria-hidden="true">
                {item.icone}
              </span>
            )}
            <span className="app-menu__text">
              <span className="app-menu__label">{item.label}</span>
              {item.descricao && (
                <span className="app-menu__desc">{item.descricao}</span>
              )}
            </span>
          </button>
        ))}
      </div>
    </AnchoredPopover>
  );
}
