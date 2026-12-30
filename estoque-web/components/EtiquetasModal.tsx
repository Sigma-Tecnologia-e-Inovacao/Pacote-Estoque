import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Button, ErrorState, InlineBanner, Spinner } from 'br-inova-design-system';
import { errorMessage } from '../api/apiError';
import type { LocalizacaoNoDto } from '../api/generated';
import { arvoreDeLocaisQuery, itemQuery } from '../api/queries';
import {
  ETIQUETAS_POR_FOLHA,
  MAXIMO_DE_ETIQUETAS,
  emFolhas,
  etiquetaDoItem,
  etiquetaDoLocal,
  limitarEtiquetas,
} from '../lib/etiquetas';
import type { Etiqueta, TipoDeEtiqueta } from '../lib/etiquetas';
import { DialogoModal } from './DialogoModal';
import { QrSvg } from './QrSvg';

/** Todos os nós da árvore, em ordem (pai antes dos filhos). */
function achatar(nos: LocalizacaoNoDto[]): LocalizacaoNoDto[] {
  return nos.flatMap(n => [n, ...achatar(n.filhos)]);
}

interface EtiquetasModalProps {
  tipo: TipoDeEtiqueta;
  /** Ids dos locais ou dos itens a imprimir (no máximo `MAXIMO_DE_ETIQUETAS` por vez). */
  ids: readonly number[];
  onFechar: () => void;
}

/**
 * Janela com as etiquetas QR para imprimir em folha A4 (3 colunas por 7 linhas). Local: QR `END:<código>`, caminho e
 * código. Item: QR `ITM:<id>`, descrição e código. A impressão é a do navegador (Imprimir ou Salvar como PDF): a janela
 * vai para o `<body>` (portal) e o CSS `.app-etq-portal` esconde o resto da página na impressão.
 */
export function EtiquetasModal({ tipo, ids, onFechar }: EtiquetasModalProps) {
  const { ids: pedidos, cortado } = useMemo(() => limitarEtiquetas(ids), [ids]);

  const arvoreQ = useQuery({ ...arvoreDeLocaisQuery(true), enabled: tipo === 'local' });
  const itensQ = useQueries({
    queries: (tipo === 'item' ? pedidos : []).map(id => itemQuery(id)),
  });

  const { etiquetas, carregando, erro, faltam } = useMemo(() => {
    if (tipo === 'local') {
      const porId = new Map(achatar(arvoreQ.data?.itens ?? []).map(l => [l.id, l]));
      const achados = pedidos.flatMap(id => {
        const local = porId.get(id);
        return local ? [etiquetaDoLocal(local)] : [];
      });
      return {
        etiquetas: achados as Etiqueta[],
        carregando: arvoreQ.isLoading,
        erro: arvoreQ.isError && !arvoreQ.data ? arvoreQ.error : null,
        faltam: arvoreQ.data ? pedidos.length - achados.length : 0,
      };
    }
    const achados = itensQ.flatMap(q => (q.data ? [etiquetaDoItem(q.data)] : []));
    return {
      etiquetas: achados as Etiqueta[],
      carregando: itensQ.some(q => q.isLoading),
      erro: itensQ.find(q => q.isError)?.error ?? null,
      faltam: itensQ.filter(q => q.isError).length,
    };
  }, [tipo, pedidos, arvoreQ.data, arvoreQ.isLoading, arvoreQ.isError, arvoreQ.error, itensQ]);

  const folhas = emFolhas(etiquetas);
  const titulo = tipo === 'local' ? 'Etiquetas de locais' : 'Etiquetas de itens';

  return createPortal(
    <div className="app-etq-portal">
      <DialogoModal titulo={titulo} onFechar={onFechar} larga>
        <div className="app-dialog__body app-etq-modal">
          <div className="app-etq-tela">
            <h3 className="app-h3">{titulo}</h3>
            <p className="app-hint">Folha A4, 3 colunas por 7 linhas (21 etiquetas). Use Imprimir (ou Salvar como PDF).</p>
            {cortado && (
              <InlineBanner tone="warning">
                São no máximo {MAXIMO_DE_ETIQUETAS} etiquetas por vez; as demais ficaram de fora. Imprima o resto em
                outra leva.
              </InlineBanner>
            )}
            {faltam > 0 && !carregando && (
              <InlineBanner tone="warning">
                {faltam === 1 ? '1 etiqueta não foi gerada' : `${faltam} etiquetas não foram geradas`}: o cadastro não
                foi encontrado.
              </InlineBanner>
            )}
            {etiquetas.length > 0 && (
              <p className="app-hint" aria-live="polite">
                {etiquetas.length === 1 ? '1 etiqueta' : `${etiquetas.length} etiquetas`} em{' '}
                {folhas.length === 1 ? '1 folha' : `${folhas.length} folhas`} ({ETIQUETAS_POR_FOLHA} por folha).
              </p>
            )}
          </div>

          {erro && etiquetas.length === 0 ? (
            <ErrorState message={errorMessage(erro)} />
          ) : carregando && etiquetas.length === 0 ? (
            <div className="app-center">
              <Spinner label="Montando as etiquetas…" />
            </div>
          ) : etiquetas.length === 0 ? (
            <p className="app-hint">Os cadastros pedidos não foram encontrados.</p>
          ) : (
            <div className="app-etq" aria-label="Folhas de etiquetas">
              {folhas.map((folha, indice) => (
                <section key={indice} className="app-etq__folha" aria-label={`Folha ${indice + 1}`}>
                  {folha.map(etiqueta => (
                    <figure key={etiqueta.chave} className="app-etq__etiqueta">
                      <QrSvg conteudo={etiqueta.qr} rotulo={`QR ${etiqueta.qr}`} />
                      <figcaption className="app-etq__texto">
                        <span className="app-etq__titulo">{etiqueta.titulo}</span>
                        <span className="app-etq__codigo">{etiqueta.codigo}</span>
                      </figcaption>
                    </figure>
                  ))}
                </section>
              ))}
            </div>
          )}

          <div className="app-actions app-etq-tela">
            <Button variant="ghost" onClick={onFechar}>
              Fechar
            </Button>
            <Button onClick={() => window.print()} disabled={etiquetas.length === 0}>
              Imprimir
            </Button>
          </div>
        </div>
      </DialogoModal>
    </div>,
    document.body,
  );
}
