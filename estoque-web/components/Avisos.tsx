import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, InlineBanner } from 'br-inova-design-system';
import {
  AvisosContext,
  SOMEM_SOZINHOS,
  tempoVisivel,
} from '../hooks/useAvisos';
import type { NovoAviso } from '../hooks/useAvisos';
import { trazerAvisosParaFrente } from '../lib/avisosNaFrente';

interface Aviso extends NovoAviso {
  id: number;
}

/**
 * The messages of the app (success, info, warning, danger), kept in one place
 * and shown in a fixed, accessible live region at the top right of the page,
 * so they never push the content down. A message is shown once: it lives only here
 * (not in the router state, the URL or the session), so it cannot come back
 * when the user navigates, goes back or reloads.
 */
export function AvisosProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const proximo = useRef(1);

  const dispensar = useCallback((id: number) => {
    setAvisos(atuais => atuais.filter(aviso => aviso.id !== id));
  }, []);

  const avisar = useCallback((novo: NovoAviso) => {
    setAvisos(atuais => {
      // The same message again replaces the old one (and restarts its time).
      const semRepetida = atuais.filter(
        aviso => !(aviso.tom === novo.tom && aviso.texto === novo.texto),
      );
      return [...semRepetida, { ...novo, id: proximo.current++ }].slice(-4);
    });
  }, []);

  const api = useMemo(() => ({ avisar }), [avisar]);

  // In front of any open modal dialog, every time the messages change.
  useEffect(() => {
    trazerAvisosParaFrente();
  }, [avisos]);

  return (
    <AvisosContext.Provider value={api}>
      {children}
      <div className="app-toasts" aria-live="polite" aria-atomic="false">
        {avisos.map(aviso => (
          <AvisoItem key={aviso.id} aviso={aviso} onDispensar={dispensar} />
        ))}
      </div>
    </AvisosContext.Provider>
  );
}

function AvisoItem({
  aviso,
  onDispensar,
}: {
  aviso: Aviso;
  onDispensar: (id: number) => void;
}) {
  const [pausado, setPausado] = useState(false);
  const some = SOMEM_SOZINHOS.includes(aviso.tom);

  useEffect(() => {
    if (!some || pausado) return;
    const timer = window.setTimeout(
      () => onDispensar(aviso.id),
      tempoVisivel(aviso.tom),
    );
    return () => window.clearTimeout(timer);
  }, [some, pausado, aviso.id, aviso.tom, onDispensar]);

  return (
    <div
      className="app-toast"
      // Paused while the pointer is over it, while it has the focus and from the
      // moment it is pressed: it can never disappear between the press and the click.
      onPointerDown={() => setPausado(true)}
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={() => setPausado(false)}
    >
      <InlineBanner
        tone={aviso.tom}
        onDismiss={() => onDispensar(aviso.id)}
        action={
          aviso.acao ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                aviso.acao?.aoClicar();
                onDispensar(aviso.id);
              }}
            >
              {aviso.acao.rotulo}
            </Button>
          ) : undefined
        }
      >
        {aviso.texto}
      </InlineBanner>
    </div>
  );
}
