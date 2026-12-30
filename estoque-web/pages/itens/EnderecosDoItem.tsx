import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, ErrorState, SectionHeading, Spinner } from 'br-inova-design-system';
import type { ItemResponseDto } from '../../api/generated';
import { errorMessage } from '../../api/apiError';
import { useSessao } from '../../auth/session';
import { enderecosDoItemQuery } from '../../api/queries';
import { formatNumber, formatQuantity } from '../../lib/format';

/**
 * "Onde está": the addresses that hold some of the item, with the path ("Estante > Andar 1 > Gaveta 1"), the
 * quantity in the item's unit and the volume. An editor can move stock out of an address ("Transferir" opens the
 * transfer with the item and the origin filled in). A system address ("Sem endereço", "Recebimento") shows by its own
 * name, with a badge.
 */
export function EnderecosDoItem({ item }: { item: ItemResponseDto }) {
  const enderecosQ = useQuery(enderecosDoItemQuery(item.id));
  const navigate = useNavigate();
  const { podeEditar } = useSessao();
  const enderecos = enderecosQ.data?.itens;

  return (
    <Card padding="md">
      <SectionHeading as="h3">Onde está</SectionHeading>

      {enderecosQ.isLoading && <Spinner label="Carregando endereços…" />}
      {enderecosQ.isError && !enderecos && (
        <ErrorState
          message={errorMessage(enderecosQ.error)}
          onRetry={() => enderecosQ.refetch()}
        />
      )}

      {enderecos && enderecos.length === 0 && (
        <p className="app-muted">Sem saldo em nenhum endereço.</p>
      )}

      {enderecos && enderecos.length > 0 && (
        <ul className="app-enderecos">
          {enderecos.map(e => (
            <li key={e.localizacaoId} className="app-enderecos__linha">
              <span className="app-enderecos__local">
                <span className="app-strong">{e.caminho}</span>
                {e.sistema && <Badge variant="default">Sistema</Badge>}
              </span>
              <span className="app-enderecos__saldo">
                <span>{formatQuantity(e.quantidade, item.unidade)}</span>
                <span className="app-muted">Volume {formatNumber(e.volume)}</span>
              </span>
              {podeEditar && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Transferir de ${e.caminho}`}
                  onClick={() => navigate(`/transferencia?itemId=${item.id}&origemId=${e.localizacaoId}`)}
                >
                  Transferir
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
