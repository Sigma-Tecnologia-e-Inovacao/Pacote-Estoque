import { useEffect, useRef, useState } from 'react';
import { Button, InlineBanner, Spinner } from 'br-inova-design-system';
import { DialogoModal } from './DialogoModal';

/** O mesmo texto lido de novo dentro deste tempo é o mesmo QR ainda na frente da câmera, não uma leitura nova. */
export const PAUSA_ENTRE_LEITURAS_MS = 1500;

interface LeitorDeCameraProps {
  /** Recebe o texto de cada QR lido (a mesma função do leitor USB). */
  aoLer: (texto: string) => void;
  onFechar: () => void;
  /** O resultado da última leitura, mostrado aqui porque a janela cobre o resto da tela. */
  aviso?: { tom: 'success' | 'warning' | 'danger'; texto: string } | null;
  /** Quanto já está no lote (ex.: "2 itens no lote"). */
  resumo?: string;
}

/** O que a pessoa precisa saber quando a câmera não abre (em português, sem o texto técnico do navegador). */
function mensagemDoErro(erro: unknown): string {
  const nome = erro instanceof Error ? erro.name : '';
  if (nome === 'NotAllowedError' || nome === 'SecurityError') {
    return 'A câmera foi bloqueada. Permita o uso da câmera no navegador e tente de novo.';
  }
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError') {
    return 'Nenhuma câmera foi encontrada neste aparelho.';
  }
  if (nome === 'NotReadableError') {
    return 'A câmera está em uso por outro programa.';
  }
  return 'Não foi possível usar a câmera.';
}

/**
 * Janela com a câmera para ler os QR (zxing, carregado só quando a janela abre). Cada QR decodificado vai para
 * `aoLer`; a janela fica aberta para ler vários em sequência (o lote continua atrás). Sem câmera, sem permissão ou sem
 * HTTPS, mostra o motivo e o leitor USB segue valendo.
 */
export function LeitorDeCamera({ aoLer, onFechar, aviso, resumo }: LeitorDeCameraProps) {
  const video = useRef<HTMLVideoElement>(null);
  const aoLerRef = useRef(aoLer);
  aoLerRef.current = aoLer;
  const [erro, setErro] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState(true);

  useEffect(() => {
    let parado = false;
    let controles: { stop: () => void } | null = null;
    let ultimo = { texto: '', quando: 0 };

    const abrir = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setErro('A câmera só funciona em endereço seguro (HTTPS) e em navegador que a ofereça.');
        setAbrindo(false);
        return;
      }
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (parado || !video.current) return;
        const leitor = new BrowserQRCodeReader();
        controles = await leitor.decodeFromVideoDevice(undefined, video.current, (resultado) => {
          if (!resultado) return;
          const texto = resultado.getText();
          const agora = Date.now();
          if (texto === ultimo.texto && agora - ultimo.quando < PAUSA_ENTRE_LEITURAS_MS) {
            ultimo = { texto, quando: agora };
            return;
          }
          ultimo = { texto, quando: agora };
          aoLerRef.current(texto);
        });
        if (parado) controles.stop();
      } catch (e) {
        if (!parado) setErro(mensagemDoErro(e));
      } finally {
        if (!parado) setAbrindo(false);
      }
    };
    void abrir();

    return () => {
      parado = true;
      controles?.stop();
    };
  }, []);

  return (
    <DialogoModal titulo="Câmera para ler QR" onFechar={onFechar} larga>
      <div className="app-dialog__body">
        <h3 className="app-h3">Ler QR com a câmera</h3>
        {erro ? (
          <p role="alert">{erro}</p>
        ) : (
          <>
            <p className="app-hint">Aponte a câmera para a etiqueta. Cada QR lido entra no lote; pode ler vários em sequência.</p>
            <div aria-live="polite" className="app-camera__aviso">
              {aviso && <InlineBanner tone={aviso.tom}>{aviso.texto}</InlineBanner>}
            </div>
            <div className="app-camera">
              <video ref={video} className="app-camera__video" playsInline muted aria-label="Imagem da câmera" />
              {abrindo && (
                <div className="app-camera__espera">
                  <Spinner label="Abrindo a câmera…" />
                </div>
              )}
            </div>
          </>
        )}
        <div className="app-actions app-camera__rodape">
          {resumo && <span className="app-hint">{resumo}</span>}
          <Button onClick={onFechar}>Fechar</Button>
        </div>
      </div>
    </DialogoModal>
  );
}
