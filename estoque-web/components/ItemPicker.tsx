import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Combobox } from 'br-inova-design-system';
import type { ComboboxOption } from 'br-inova-design-system';
import { itensListQuery } from '../api/queries';
import { StatusItem } from '../api/generated';
import type { ItemResponseDto } from '../api/generated';
import { useDebounced } from '../hooks/useDebounced';
import { formatQuantity } from '../lib/format';
import { STATUS_LABEL, STATUS_VARIANT } from '../lib/labels';

interface ItemPickerProps {
  onSelect: (item: ItemResponseDto) => void;
  error?: string;
}

/**
 * Search-as-you-type item chooser. It only asks the API for the first
 * results of the typed text (`GET /v1/itens?busca=`); the `Combobox` of the
 * design system neither filters nor fetches. A BAIXADO item is listed but
 * cannot be chosen, because it accepts no movement.
 */
export function ItemPicker({ onSelect, error }: ItemPickerProps) {
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 300);

  const { data, isFetching } = useQuery({
    ...itensListQuery({ busca: debounced, pageSize: 8 }),
    enabled: debounced.length > 0,
  });

  const items = useMemo(
    () => (debounced.length > 0 ? (data?.items ?? []) : []),
    [data, debounced],
  );

  const options: ComboboxOption[] = items.map(item => ({
    value: String(item.id),
    label: `${item.codigo} — ${item.descricao}`,
    disabled: item.status === StatusItem.Baixado,
    description: (
      <span className="app-row">
        <span>Saldo: {formatQuantity(item.quantidade, item.unidade)}</span>
        <Badge variant={STATUS_VARIANT[item.status]}>
          {STATUS_LABEL[item.status]}
        </Badge>
      </span>
    ),
  }));

  return (
    <Combobox
      label="Item"
      required
      placeholder="Digite código, NP ou descrição"
      options={options}
      loading={isFetching || query.trim() !== debounced}
      emptyText="Nenhum item encontrado."
      error={error}
      onQueryChange={setQuery}
      onChange={value => {
        const chosen = items.find(item => String(item.id) === value);
        if (chosen) {
          onSelect(chosen);
        }
      }}
    />
  );
}
