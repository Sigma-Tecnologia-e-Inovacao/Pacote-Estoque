import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { trazerAvisosParaFrente } from '../lib/avisosNaFrente';

interface DialogoModalProps {
  /** Accessible name of the dialog. */
  titulo: string;
  /** Esc (and anything else that asks to close). Not called while `ocupado`. */
  onFechar: () => void;
  /** A request is running: Esc does not close the dialog. */
  ocupado?: boolean;
  /** Wider popup, for forms with a lot of fields. */
  larga?: boolean;
  /** Narrow popup, for a short question or a short list that opens over another dialog. */
  estreita?: boolean;
  children: ReactNode;
}

/**
 * Where a popup that opens from `origem` must be drawn. A modal dialog sits in the top layer, above
 * everything in the `<body>`: a popup portaled to the body would open BEHIND it. Inside a dialog,
 * it goes into that dialog (outside its form); anywhere else, into the body.
 */
export function ondeDesenharOPopup(origem: Element | null): HTMLElement {
  return (origem?.closest('dialog') as HTMLElement | null) ?? document.body;
}

/**
 * Modal popup (native `<dialog>`: modal, traps the focus and closes with Esc),
 * styled like the other dialog of the app (`.app-dialog`). It is open for as
 * long as it is mounted: render it only while it should be on screen.
 */
export function DialogoModal({
  titulo,
  onFechar,
  ocupado,
  larga,
  estreita,
  children,
}: DialogoModalProps) {
  const dialogo = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogo.current;
    if (!el || el.open) return;
    if (typeof el.showModal === 'function') el.showModal();
    else el.setAttribute('open', '');
    // Opened after a message: the message must stay in front of the dialog.
    trazerAvisosParaFrente();
  }, []);

  return (
    <dialog
      ref={dialogo}
      className={
        larga
          ? 'app-dialog app-dialog--larga'
          : estreita
            ? 'app-dialog app-dialog--estreita'
            : 'app-dialog'
      }
      aria-label={titulo}
      onCancel={event => {
        event.preventDefault();
        // O React propaga o `cancel` aos dialogs de fora: só a janela de cima fecha.
        event.stopPropagation();
        if (!ocupado) onFechar();
      }}
    >
      {children}
    </dialog>
  );
}
