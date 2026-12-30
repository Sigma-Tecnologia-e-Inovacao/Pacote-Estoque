import { useEffect, useState } from 'react';

/**
 * Whether a CSS media query matches right now, kept up to date as the window changes (a phone turned
 * sideways, a window resized). Where `matchMedia` does not exist (tests) it is always `false`.
 */
export function useMediaQuery(consulta: string): boolean {
  const existe = typeof window !== 'undefined' && !!window.matchMedia;
  const [casa, setCasa] = useState(
    () => existe && window.matchMedia(consulta).matches,
  );

  useEffect(() => {
    if (!existe) return;
    const lista = window.matchMedia(consulta);
    const atualizar = () => setCasa(lista.matches);
    atualizar();
    lista.addEventListener('change', atualizar);
    return () => lista.removeEventListener('change', atualizar);
  }, [consulta, existe]);

  return casa;
}
