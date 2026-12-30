import { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrSvgProps {
  /** O que o QR guarda (`END:<código>` ou `ITM:<id>`). */
  conteudo: string;
  /** Texto para leitor de tela (o QR em si não tem como ser lido). */
  rotulo: string;
}

/**
 * O QR como SVG desenhado pelo próprio React (um traço por linha de módulos escuros), sem HTML injetado.
 * Correção de erro alta, como o QR do catálogo: aguenta sujeira e dobra no papel. A margem em volta (4 módulos)
 * é a que os leitores esperam.
 */
export function QrSvg({ conteudo, rotulo }: QrSvgProps) {
  const { tamanho, caminho } = useMemo(() => {
    const qr = QRCode.create(conteudo, { errorCorrectionLevel: 'H' });
    const lado = qr.modules.size;
    const margem = 4;
    let tracos = '';
    for (let linha = 0; linha < lado; linha++) {
      let coluna = 0;
      while (coluna < lado) {
        if (!qr.modules.get(linha, coluna)) {
          coluna++;
          continue;
        }
        const inicio = coluna;
        while (coluna < lado && qr.modules.get(linha, coluna)) coluna++;
        tracos += `M${inicio + margem} ${linha + margem}h${coluna - inicio}v1h-${coluna - inicio}z`;
      }
    }
    return { tamanho: lado + margem * 2, caminho: tracos };
  }, [conteudo]);

  return (
    <svg
      className="app-qr"
      viewBox={`0 0 ${tamanho} ${tamanho}`}
      role="img"
      aria-label={rotulo}
      shapeRendering="crispEdges"
    >
      <rect width={tamanho} height={tamanho} fill="#ffffff" />
      <path d={caminho} fill="#000000" />
    </svg>
  );
}
