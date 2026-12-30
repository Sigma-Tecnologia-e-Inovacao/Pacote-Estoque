import { Card } from 'br-inova-design-system';
import { urlManual } from '../../api/arquivos';
import type { ItemResponseDto } from '../../api/generated';
import { Ausente } from '../../components/Ausente';
import { ItemThumb } from '../../components/ItemThumb';
import { formatMoney, temValor } from '../../lib/format';

const formatarTamanho = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Picture, nota fiscal de entrada and manual of the item. The manual buttons
 * only exist when there is a file.
 */
export function ItemDetalhes({ item }: { item: ItemResponseDto }) {
  return (
    <Card padding="md">
      <div className="app-detail">
        <ItemThumb item={item} grande />
        <dl className="app-detail__list">
          <div>
            <dt className="app-label">Nota fiscal</dt>
            <dd>{item.notaFiscal ?? <Ausente />}</dd>
          </div>
          <div>
            <dt className="app-label">Valor unitário</dt>
            <dd>
              {temValor(item.valorUnitario) ? (
                formatMoney(item.valorUnitario)
              ) : (
                <Ausente />
              )}
            </dd>
          </div>
          <div>
            <dt className="app-label">Valor total</dt>
            <dd>
              {temValor(item.valorTotal) ? (
                <span className="app-strong">
                  {formatMoney(item.valorTotal)}
                </span>
              ) : (
                <Ausente />
              )}
            </dd>
          </div>
          <div>
            <dt className="app-label">Manual</dt>
            <dd>
              {item.temManual ? (
                <span className="app-stack-1">
                  <span>
                    {item.manualNome}
                    {item.manualTamanho !== null &&
                      ` · ${formatarTamanho(item.manualTamanho)}`}
                  </span>
                  <span className="app-row">
                    <a
                      className="brds-btn brds-btn--secondary brds-btn--sm"
                      href={urlManual(item.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir manual
                    </a>
                    <a
                      className="brds-btn brds-btn--secondary brds-btn--sm"
                      href={urlManual(item.id, true)}
                      download
                    >
                      Baixar manual
                    </a>
                  </span>
                </span>
              ) : (
                <Ausente />
              )}
            </dd>
          </div>
        </dl>
      </div>
    </Card>
  );
}
