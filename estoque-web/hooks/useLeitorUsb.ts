import { useEffect, useRef } from 'react';

/** Entre uma tecla e outra do leitor passam poucos milissegundos; uma pessoa digitando leva bem mais. */
export const INTERVALO_DO_LEITOR_MS = 50;

/** Rajada sem o prefixo das etiquetas: só conta como leitura (de outro código) a partir deste tamanho. */
export const MINIMO_SEM_PREFIXO = 6;

/**
 * O prefixo das etiquetas deste estoque. Além de ':', aceita 'Ç'/'ç' e ';': é o que chega quando o leitor está
 * configurado como teclado US num Windows com teclado ABNT2 (a tecla do ':' no US é a do 'Ç' no ABNT2).
 */
export const PREFIXO_DA_ETIQUETA = /^(END|ITM)[:;Çç]/i;

/** Campo numérico que aceita a leitura (Quantidade da linha): marcado com `data-leitor="sim"`. */
export const ATRIBUTO_DO_CAMPO_LEITOR = 'data-leitor';

type Alvo = 'pagina' | 'campo-leitor' | 'campo-livre';

const tipoDoAlvo = (alvo: EventTarget | null): Alvo => {
  if (!(alvo instanceof HTMLElement)) return 'pagina';
  if (alvo.tagName === 'INPUT' && alvo.getAttribute(ATRIBUTO_DO_CAMPO_LEITOR) === 'sim') return 'campo-leitor';
  if (alvo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)) return 'campo-livre';
  return 'pagina';
};

const numerico = (tecla: string) => /^[0-9.,]$/.test(tecla);

/**
 * Leitor de código USB: ele "digita" o texto do QR de uma vez, como um teclado, e termina com Enter. Escuta a página
 * toda (na fase de captura), junta as teclas que chegam em rajada e, no Enter, entrega o texto se ele começa com
 * `END:` ou `ITM:` (as etiquetas deste estoque) ou se é uma rajada de outro código (>= 6 caracteres: a tela avisa que
 * não é etiqueta); nos dois casos o Enter não chega ao botão focado. Campos de texto livre (observação, responsável)
 * não capturam. Campos numéricos marcados com `data-leitor="sim"` capturam: neles nenhuma letra entra e, depois do
 * prefixo reconhecido, nenhuma tecla da leitura entra no campo. Só quando `ativo`.
 */
export function useLeitorUsb(aoLer: (texto: string) => void, ativo: boolean) {
  const aoLerRef = useRef(aoLer);
  aoLerRef.current = aoLer;

  useEffect(() => {
    if (!ativo) return;
    let buffer = '';
    let ultimaTecla = 0;

    const aoTeclar = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const alvo = tipoDoAlvo(event.target);
      if (alvo === 'campo-livre') {
        buffer = '';
        return;
      }
      const agora = Date.now();
      const emRajada = agora - ultimaTecla <= INTERVALO_DO_LEITOR_MS;
      if (event.key === 'Enter') {
        const texto = buffer;
        buffer = '';
        const etiqueta = PREFIXO_DA_ETIQUETA.test(texto) && texto.length > 4;
        const outroCodigo = emRajada && texto.length >= MINIMO_SEM_PREFIXO;
        if (etiqueta || outroCodigo) {
          event.preventDefault();
          aoLerRef.current(texto);
        }
        return;
      }
      if (event.key.length !== 1) return;
      if (!emRajada) buffer = '';
      ultimaTecla = agora;
      buffer += event.key;
      // No campo numérico da leitura: letra nunca entra (ela trocaria o texto selecionado por nada) e, reconhecido o
      // prefixo, os dígitos da etiqueta também não.
      if (alvo === 'campo-leitor' && (!numerico(event.key) || PREFIXO_DA_ETIQUETA.test(buffer))) {
        event.preventDefault();
      }
    };

    window.addEventListener('keydown', aoTeclar, true);
    return () => window.removeEventListener('keydown', aoTeclar, true);
  }, [ativo]);
}
