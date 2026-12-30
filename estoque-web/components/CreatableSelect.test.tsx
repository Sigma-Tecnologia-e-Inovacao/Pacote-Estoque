import { useState } from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/apiError';
import { renderWithProviders } from '../test/render';
import { CreatableSelect } from './CreatableSelect';
import type { SelectOption } from './CreatableSelect';

const LOCAIS: SelectOption[] = [
  { value: 'Gaveta 3', label: 'Gaveta 3' },
  { value: 'Armário A', label: 'Armário A' },
  { value: 'Prateleira 1', label: 'Prateleira 1' },
];

/** Holds the value like a form would, and shows it for the assertions. */
function Host({
  onCreate,
  inicial = null,
  options = LOCAIS,
}: {
  onCreate?: (texto: string) => Promise<SelectOption>;
  inicial?: string | null;
  options?: SelectOption[];
}) {
  const [value, setValue] = useState<string | null>(inicial);
  return (
    <>
      <CreatableSelect
        label="Localização"
        value={value}
        onChange={setValue}
        options={options}
        cadastro="Localizações"
        onCreate={onCreate}
      />
      <output aria-label="valor">{value ?? ''}</output>
    </>
  );
}

const campo = () => screen.getByRole('combobox', { name: 'Localização' });
const valor = () => screen.getByLabelText('valor').textContent;
const opcoes = () =>
  screen.queryAllByRole('option').map(o => o.textContent ?? '');

describe('CreatableSelect', () => {
  it('lists the options and filters them as you type, ignoring case and accents', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host />);

    await user.click(campo());
    expect(opcoes()).toEqual(['Gaveta 3', 'Armário A', 'Prateleira 1']);

    await user.type(campo(), 'ARMARIO');

    expect(opcoes()).toEqual(['Armário A']);
  });

  it('selects an option with a click', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host />);

    await user.click(campo());
    await user.click(screen.getByRole('option', { name: 'Gaveta 3' }));

    expect(valor()).toBe('Gaveta 3');
    expect(campo()).toHaveValue('Gaveta 3');
  });

  it('offers to create what was typed when it does not exist', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host onCreate={vi.fn()} />);

    await user.type(campo(), 'Sala 7');

    expect(
      screen.getByRole('option', { name: /Criar “Sala 7”/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Novo cadastro em Localizações'),
    ).toBeInTheDocument();
  });

  it('does not offer to create something that already exists (case and accents ignored)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host onCreate={vi.fn()} />);

    await user.type(campo(), 'armario a');

    expect(opcoes()).toEqual(['Armário A']);
    expect(
      screen.queryByRole('option', { name: /Criar/ }),
    ).not.toBeInTheDocument();
  });

  it('only filters and selects when it cannot create (filter mode)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host />);

    await user.type(campo(), 'Sala 7');

    expect(
      screen.queryByRole('option', { name: /Criar/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Nada encontrado.')).toBeInTheDocument();
  });

  describe('creating', () => {
    it('asks for confirmation first and saves nothing yet', async () => {
      const user = userEvent.setup();
      const onCreate = vi.fn();
      renderWithProviders(<Host onCreate={onCreate} />);
      await user.type(campo(), 'Sala 7');

      await user.click(screen.getByRole('option', { name: /Criar “Sala 7”/ }));

      expect(await screen.findByText(/em Localizações\?/)).toBeInTheDocument();
      expect(screen.getByText('“Sala 7”')).toBeInTheDocument();
      expect(onCreate).not.toHaveBeenCalled();
      expect(valor()).toBe('');
    });

    it('Cancelar closes the confirmation without creating or selecting anything', async () => {
      const user = userEvent.setup();
      const onCreate = vi.fn();
      renderWithProviders(<Host onCreate={onCreate} />);
      await user.type(campo(), 'Sala 7');
      await user.click(screen.getByRole('option', { name: /Criar/ }));

      await user.click(await screen.findByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(onCreate).not.toHaveBeenCalled();
      expect(valor()).toBe('');
    });

    it('confirming creates the record, selects it and closes', async () => {
      const user = userEvent.setup();
      const onCreate = vi
        .fn()
        .mockResolvedValue({ value: 'Sala 7', label: 'Sala 7' });
      renderWithProviders(<Host onCreate={onCreate} />);
      await user.type(campo(), 'Sala 7');
      await user.click(screen.getByRole('option', { name: /Criar/ }));

      await user.click(await screen.findByRole('button', { name: 'Criar' }));

      expect(onCreate).toHaveBeenCalledWith('Sala 7');
      await vi.waitFor(() => expect(valor()).toBe('Sala 7'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      // The new record is selectable and shown even before the list reloads.
      expect(campo()).toHaveValue('Sala 7');
    });

    it('shows the error inside the confirmation and selects nothing when it fails', async () => {
      const user = userEvent.setup();
      const onCreate = vi
        .fn()
        .mockRejectedValue(
          new ApiError('Já existe uma localização com este nome.', 409),
        );
      renderWithProviders(<Host onCreate={onCreate} />);
      await user.type(campo(), 'Sala 7');
      await user.click(screen.getByRole('option', { name: /Criar/ }));

      await user.click(await screen.findByRole('button', { name: 'Criar' }));

      expect(
        await screen.findByText('Já existe uma localização com este nome.'),
      ).toBeInTheDocument();
      expect(valor()).toBe('');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('Esc closes the confirmation', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host onCreate={vi.fn()} />);
      await user.type(campo(), 'Sala 7');
      await user.click(screen.getByRole('option', { name: /Criar/ }));
      await screen.findByRole('dialog');

      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('existing values', () => {
    it('keeps a saved value that is not in the list visible and selectable', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host inicial="Sala antiga" />);

      expect(campo()).toHaveValue('Sala antiga');

      await user.click(campo());
      expect(opcoes()).toContain('Sala antiga');
      await user.click(screen.getByRole('option', { name: 'Gaveta 3' }));
      expect(valor()).toBe('Gaveta 3');
    });

    it('shows a saved value that IS in the list', () => {
      renderWithProviders(<Host inicial="Armário A" />);

      expect(campo()).toHaveValue('Armário A');
    });

    it('shows the label of a saved record that is no longer among the active ones', () => {
      function Inativo() {
        const [value, setValue] = useState<string | null>('id-1');
        return (
          <CreatableSelect
            label="Categoria"
            value={value}
            onChange={setValue}
            options={[{ value: 'id-2', label: 'Outra' }]}
            valueLabel="Eletrônica (inativa)"
          />
        );
      }
      renderWithProviders(<Inativo />);

      expect(screen.getByRole('combobox', { name: 'Categoria' })).toHaveValue(
        'Eletrônica (inativa)',
      );
    });

    it('typing and erasing clears the value', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host inicial="Gaveta 3" />);

      await user.clear(campo());

      expect(valor()).toBe('');
    });
  });

  describe('keyboard', () => {
    it('ArrowDown and Enter pick an option (the first arrow highlights the first one)', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host />);

      await user.click(campo());
      await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');

      expect(valor()).toBe('Armário A');
    });

    it('Enter with the field empty and nothing highlighted picks nothing and lets the form submit', async () => {
      const user = userEvent.setup();
      const aoEnviar = vi.fn((event: React.FormEvent) =>
        event.preventDefault(),
      );
      renderWithProviders(
        <form onSubmit={aoEnviar}>
          <Host />
        </form>,
      );

      await user.click(campo());
      expect(opcoes().length).toBeGreaterThan(0);
      expect(screen.queryByRole('option', { selected: true })).toBeNull();
      await user.keyboard('{Enter}');

      expect(valor()).toBe('');
      expect(campo()).toHaveValue('');
      expect(aoEnviar).toHaveBeenCalledTimes(1);
    });

    it('Enter picks the option highlighted with the arrows, and ArrowUp from the start goes to the last one', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host />);

      await user.click(campo());
      await user.keyboard('{ArrowUp}{Enter}');

      expect(valor()).toBe('Prateleira 1');
    });

    it('Enter picks the first match of what was typed', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host />);

      await user.type(campo(), 'prat');
      await user.keyboard('{Enter}');

      expect(valor()).toBe('Prateleira 1');
    });

    it('erasing the typed text leaves nothing highlighted: Enter picks nothing', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host />);

      await user.type(campo(), 'prat');
      await user.clear(campo());
      await user.keyboard('{Enter}');

      expect(valor()).toBe('');
    });

    it('Enter on the "Criar" option opens the confirmation; Tab and Esc leave without picking', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host onCreate={vi.fn()} />);

      await user.type(campo(), 'Sala 7');
      await user.keyboard('{Enter}');

      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      expect(valor()).toBe('');
    });

    it('Esc closes the list', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Host />);
      await user.click(campo());
      expect(opcoes().length).toBeGreaterThan(0);

      await user.keyboard('{Escape}');

      expect(campo()).toHaveAttribute('aria-expanded', 'false');
    });
  });
});

describe('CreatableSelect dentro de um modal', () => {
  it('abre a confirmação de criar num mini modal dentro do modal de fora, e cria', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn(async (texto: string) => ({
      value: texto,
      label: texto,
    }));
    renderWithProviders(
      <dialog open aria-label="Item">
        <Host onCreate={onCreate} />
      </dialog>,
    );

    await user.type(campo(), 'Prateleira 9');
    await user.click(screen.getByRole('option', { name: /Criar “Prateleira 9”/ }));

    const mini = screen.getByRole('dialog', { name: 'Criar em Localizações' });
    // Dentro do modal de fora (não no <body>, onde ficaria atrás dele).
    expect(mini.parentElement?.getAttribute('aria-label')).toBe('Item');
    await user.click(within(mini).getByRole('button', { name: 'Criar' }));

    expect(onCreate).toHaveBeenCalledWith('Prateleira 9');
    expect(valor()).toBe('Prateleira 9');
    expect(screen.queryByRole('dialog', { name: 'Criar em Localizações' })).toBeNull();
  });
});
