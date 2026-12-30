import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  InlineBanner,
  SectionHeading,
  Spinner,
} from 'br-inova-design-system';
import { AppIcon } from '../../components/AppIcon';
import { env } from '../../config/env';
import { recusaDoArquivo } from './conferencia';

type Estado = 'parado' | 'sobre' | 'lendo';

/**
 * "Importar NF-e (XML)" card of the Entrada screen: drag the XML of a nota here, or choose it
 * with the button (dragging is never the only way). The file is checked and read in the browser
 * and handed to the conference screen, which asks the server for the preview. Nothing is saved.
 */
export function ImportarNfeDropzone() {
  const navigate = useNavigate();
  const entrada = useRef<HTMLInputElement>(null);
  const cartao = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<Estado>('parado');
  const [recusa, setRecusa] = useState<string | null>(null);

  // A file dropped OUTSIDE the card must not make the browser open (and leave the app for) the XML.
  useEffect(() => {
    const impedir = (event: globalThis.DragEvent) => {
      if (!cartao.current?.contains(event.target as Node)) {
        event.preventDefault();
      }
    };
    window.addEventListener('dragover', impedir);
    window.addEventListener('drop', impedir);
    return () => {
      window.removeEventListener('dragover', impedir);
      window.removeEventListener('drop', impedir);
    };
  }, []);

  const ler = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    const motivo = recusaDoArquivo(arquivo, env.nfeXmlLimiteKb);
    if (motivo) {
      setEstado('parado');
      setRecusa(motivo);
      return;
    }
    setRecusa(null);
    setEstado('lendo');
    try {
      const xml = await arquivo.text();
      navigate('/entrada/nota-fiscal', { state: { xml } });
    } catch {
      setEstado('parado');
      setRecusa(`Não foi possível ler “${arquivo.name}”. Tente de novo.`);
    }
  };

  const sobre = (event: DragEvent) => {
    event.preventDefault();
    if (estado === 'parado') setEstado('sobre');
  };
  const saiu = (event: DragEvent) => {
    if (!cartao.current?.contains(event.relatedTarget as Node | null)) {
      setEstado(atual => (atual === 'sobre' ? 'parado' : atual));
    }
  };
  const soltou = (event: DragEvent) => {
    event.preventDefault();
    if (estado === 'lendo') return;
    setEstado('parado');
    void ler(event.dataTransfer.files[0]);
  };

  const lendo = estado === 'lendo';

  return (
    <Card padding="md">
      <div className="app-section">
        <SectionHeading>Importar NF-e (XML)</SectionHeading>
        <div
          ref={cartao}
          className={`app-nfe-drop${estado === 'sobre' ? ' app-nfe-drop--sobre' : ''}`}
          onDragEnter={sobre}
          onDragOver={sobre}
          onDragLeave={saiu}
          onDrop={soltou}
        >
          {lendo ? (
            <Spinner label="Lendo o arquivo…" />
          ) : (
            <>
              <AppIcon name="arrow-down-tray" size={24} />
              <span className="app-strong">
                {estado === 'sobre'
                  ? 'Solte para ler'
                  : 'Arraste o XML da nota aqui'}
              </span>
              <span className="app-muted">
                Você confere os itens antes de gravar: nada é salvo ao ler o
                arquivo.
              </span>
            </>
          )}
          <input
            ref={entrada}
            type="file"
            accept=".xml,text/xml,application/xml"
            className="app-nfe-drop__arquivo"
            aria-label="Arquivo XML da NF-e"
            tabIndex={-1}
            onChange={event => {
              const arquivo = event.target.files?.[0];
              // Choosing the same file again must read it again.
              event.target.value = '';
              void ler(arquivo);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            disabled={lendo}
            onClick={() => entrada.current?.click()}
          >
            Escolher XML
          </Button>
        </div>
        <div aria-live="polite">
          {lendo && <span className="app-hint">Lendo o arquivo…</span>}
          {recusa && <InlineBanner tone="danger">{recusa}</InlineBanner>}
        </div>
      </div>
    </Card>
  );
}
