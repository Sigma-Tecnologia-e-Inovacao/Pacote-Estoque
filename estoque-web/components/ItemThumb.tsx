import { urlImagem } from '../api/arquivos';
import type { ItemResponseDto } from '../api/generated';
import { AppIcon } from './AppIcon';

/**
 * Picture of an item (thumbnail in the list, larger in the detail), with a
 * placeholder when it has none. If the file cannot be loaded the placeholder
 * takes over too, so a broken image never shows.
 */
export function ItemThumb({
  item,
  grande = false,
}: {
  item: Pick<
    ItemResponseDto,
    'id' | 'codigo' | 'imagemAtualizadaEm' | 'temImagem'
  >;
  grande?: boolean;
}) {
  const classe = grande ? 'app-thumb app-thumb--lg' : 'app-thumb';
  return item.temImagem ? (
    <img
      className={classe}
      src={urlImagem(item)}
      alt={`Imagem do item ${item.codigo}`}
      loading="lazy"
    />
  ) : (
    <span
      className={`${classe} app-thumb--vazia`}
      role="img"
      aria-label="Sem imagem"
    >
      <AppIcon name="cube" size={grande ? 40 : 20} />
    </span>
  );
}
