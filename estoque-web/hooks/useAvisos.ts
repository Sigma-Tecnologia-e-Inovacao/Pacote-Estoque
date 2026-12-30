import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

export type TomAviso = 'success' | 'info' | 'warning' | 'danger';

export interface NovoAviso {
  tom: TomAviso;
  texto: ReactNode;
  /** One button next to the message (e.g. "Lançar entrada"). */
  acao?: { rotulo: string; aoClicar: () => void };
}

export interface AvisosApi {
  /** Shows a message. Success, info and warning fade out by themselves; danger stays until closed. */
  avisar: (aviso: NovoAviso) => void;
}

/**
 * How long a success or info message stays: about 9 seconds (8 to 10), enough to
 * read it and to use its action ("Ver histórico", "Lançar entrada").
 */
export const SUCESSO_VISIVEL_MS = 9000;

/** A warning stays longer than a success (it is usually something to act on), but not forever. */
export const AVISO_VISIVEL_MS = 15000;

/** Tones that go away by themselves; the others stay until the user closes them. */
export const SOMEM_SOZINHOS: readonly TomAviso[] = [
  'success',
  'info',
  'warning',
];

/** How long a message of this tone stays before it goes away by itself. */
export const tempoVisivel = (tom: TomAviso): number =>
  tom === 'warning' ? AVISO_VISIVEL_MS : SUCESSO_VISIVEL_MS;

export const AvisosContext = createContext<AvisosApi | null>(null);

/** `const { avisar } = useAvisos();` — shows a message from any screen. */
export function useAvisos(): AvisosApi {
  const contexto = useContext(AvisosContext);
  if (!contexto) {
    throw new Error('useAvisos precisa estar dentro de <AvisosProvider>.');
  }
  return contexto;
}
