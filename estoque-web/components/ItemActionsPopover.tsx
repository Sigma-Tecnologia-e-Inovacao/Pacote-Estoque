import { useNavigate } from 'react-router-dom';
import { Badge, Icon } from 'br-inova-design-system';
import { StatusItem } from '../api/generated';
import { useSessao } from '../auth/session';
import type { ItemResponseDto } from '../api/generated';
import { formatNumber, formatQuantity } from '../lib/format';
import { STATUS_LABEL, STATUS_VARIANT } from '../lib/labels';
import { AppIcon } from './AppIcon';
import { MenuPopover } from './MenuPopover';
import type { ItemDeMenu } from './MenuPopover';

interface Props {
  item: ItemResponseDto | null;
  /** The element the menu stays attached to (the clicked row). */
  anchor: HTMLElement | null;
  /** Viewport x of the click, to open next to the pointer. */
  anchorX?: number;
  onClose: () => void;
  /** Opens the confirmation to delete the item (offered only to an Admin). */
  onExcluir?: (item: ItemResponseDto) => void;
  /** Abre a janela com a etiqueta QR do item (todos os perfis). */
  onEtiqueta?: (item: ItemResponseDto) => void;
}

/**
 * Menu of an item, opened next to the clicked row: History, Edit, Entrada
 * and Saída, one click each, straight to the screen of the action. What the
 * profile cannot do is not offered (a viewer only sees the history; the
 * server refuses the rest anyway), and a baixado item shows Entrada and
 * Saída disabled, with the reason.
 */
export function ItemActionsPopover({
  item,
  anchor,
  anchorX,
  onClose,
  onExcluir,
  onEtiqueta,
}: Props) {
  const navigate = useNavigate();
  const { podeEditar, ehAdmin } = useSessao();

  const itens: ItemDeMenu[] = [];
  if (item) {
    const baixado = item.status === StatusItem.Baixado;
    itens.push({
      key: 'historico',
      label: 'Histórico',
      descricao: 'Entradas e saídas do item',
      icone: <AppIcon name="clock" size={20} />,
      onSelect: () => navigate(`/itens/${item.id}/historico`),
    });
    if (podeEditar) {
      itens.push(
        {
          key: 'editar',
          label: 'Editar',
          descricao: 'Alterar os dados de cadastro',
          icone: <AppIcon name="pencil-square" size={20} />,
          onSelect: () => navigate(`/itens/${item.id}/editar`),
        },
        {
          key: 'entrada',
          label: 'Entrada',
          descricao: baixado
            ? 'Item baixado não aceita entrada nem saída'
            : 'Somar ao saldo do item',
          icone: <AppIcon name="arrow-down-tray" size={20} />,
          desabilitado: baixado,
          separador: true,
          onSelect: () => navigate(`/entrada?itemId=${item.id}`),
        },
        {
          key: 'saida',
          label: 'Saída',
          descricao: baixado
            ? 'Item baixado não aceita entrada nem saída'
            : 'Subtrair do saldo do item',
          icone: <AppIcon name="arrow-up-tray" size={20} />,
          desabilitado: baixado,
          onSelect: () => navigate(`/saida?itemId=${item.id}`),
        },
      );
    }
    // Etiqueta: todos os perfis imprimem (só lê o cadastro).
    if (onEtiqueta) {
      itens.push({
        key: 'etiqueta',
        label: 'Etiqueta',
        descricao: 'Imprimir a etiqueta QR do item',
        icone: <AppIcon name="qr-code" size={20} />,
        onSelect: () => onEtiqueta(item),
      });
    }
  }

  if (item && ehAdmin && onExcluir) {
    itens.push({
      key: 'excluir',
      label: 'Excluir item',
      descricao: 'Apaga o item e todo o seu histórico',
      icone: <AppIcon name="trash" size={20} />,
      perigo: true,
      separador: true,
      onSelect: () => onExcluir(item),
    });
  }

  return (
    <MenuPopover
      // A new key per item: the focus and the position restart for each one.
      key={item?.id ?? 'nenhum'}
      open={!!item}
      anchor={anchor}
      anchorX={anchorX}
      onClose={onClose}
      ariaLabel={item ? `Ações do item ${item.codigo}` : 'Ações do item'}
      cabecalho={
        item && (
          <>
            <div className="app-row">
              <span className="app-strong">{item.codigo}</span>
              <Badge variant={STATUS_VARIANT[item.status]}>
                {STATUS_LABEL[item.status]}
              </Badge>
              {item.abaixoDoMinimo && (
                <Badge variant="danger">
                  <Icon name="exclamation-triangle" size={14} /> Abaixo do
                  mínimo
                </Badge>
              )}
            </div>
            <span className="app-descricao">{item.descricao}</span>
            <span className="app-hint">
              Saldo {formatQuantity(item.quantidade, item.unidade)}
              {item.volume > 0 ? ` · ${formatNumber(item.volume)} vol.` : ''}
            </span>
          </>
        )
      }
      itens={itens}
    />
  );
}
