import { useState } from 'react';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/apiError';
import { renderWithProviders } from '../test/render';
import { CreatableSelect } from './CreatableSelect';

/** The select lives inside a form, like on "Cadastrar item": the form must NOT submit. */
function NoFormulario({
  aoSalvar,
  onCreate,
}: {
  aoSalvar: () => void;
  onCreate: (texto: string) => Promise<{ value: string; label: string }>;
}) {
  const [value, setValue] = useState<string | null>(null);
  return (
    <form
      onSubmit={event => {
        event.preventDefault();
        aoSalvar();
      }}
    >
      <CreatableSelect
        label="Fabricante"
        value={value}
        onChange={setValue}
        options={[]}
        cadastro="Fabricantes"
        onCreate={onCreate}
      />
      <output aria-label="valor">{value ?? ''}</output>
      <button type="submit">Salvar item</button>
    </form>
  );
}

const digitarENovo = async (
  user: ReturnType<typeof userEvent.setup>,
  texto: string,
) => {
  await user.type(screen.getByRole('combobox', { name: 'Fabricante' }), texto);
  await user.click(
    await screen.findByRole('option', { name: new RegExp(`Criar “${texto}”`) }),
  );
};

describe('CreatableSelect dentro de um formulário', () => {
  it('"Criar" só cria o registro e o seleciona: o formulário não é enviado', async () => {
    const user = userEvent.setup();
    const aoSalvar = vi.fn();
    const onCreate = vi
      .fn()
      .mockResolvedValue({ value: 'f1', label: 'QA-Fab' });
    renderWithProviders(
      <NoFormulario aoSalvar={aoSalvar} onCreate={onCreate} />,
    );

    await digitarENovo(user, 'QA-Fab');
    await user.click(await screen.findByRole('button', { name: 'Criar' }));

    expect(onCreate).toHaveBeenCalledWith('QA-Fab');
    expect(screen.getByLabelText('valor')).toHaveTextContent('f1');
    expect(aoSalvar).not.toHaveBeenCalled();
  });

  it('se a criação falhar, mostra o erro e não envia o formulário', async () => {
    const user = userEvent.setup();
    const aoSalvar = vi.fn();
    const onCreate = vi
      .fn()
      .mockRejectedValue(
        new ApiError('Já existe um fabricante com este nome', 409),
      );
    renderWithProviders(
      <NoFormulario aoSalvar={aoSalvar} onCreate={onCreate} />,
    );

    await digitarENovo(user, 'QA-Fab');
    await user.click(await screen.findByRole('button', { name: 'Criar' }));

    expect(
      await screen.findByText(/Já existe um fabricante/),
    ).toBeInTheDocument();
    expect(aoSalvar).not.toHaveBeenCalled();
    expect(screen.getByLabelText('valor')).toHaveTextContent('');
  });
});
