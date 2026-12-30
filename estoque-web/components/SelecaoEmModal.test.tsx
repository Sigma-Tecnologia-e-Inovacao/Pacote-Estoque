import { useState } from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../test/render';
import { SelecaoEmModal } from './SelecaoEmModal';

const PROJETOS = [
  { value: 1, label: 'PRJ-1 — Esteira' },
  { value: 2, label: 'PRJ-2 — Robô' },
  { value: 3, label: 'PRJ-3 — Visão' },
];

function Host({ dentroDeModal = false }: { dentroDeModal?: boolean }) {
  const [ids, setIds] = useState<number[]>([]);
  const campo = (
    <SelecaoEmModal
      rotulo="Escolha os projetos"
      titulo="Projetos da linha 1"
      options={PROJETOS}
      selected={ids}
      onChange={setIds}
      buscarPlaceholder="Buscar projeto"
    />
  );
  return (
    <>
      {dentroDeModal ? <dialog open>{campo}</dialog> : campo}
      <output aria-label="ids">{ids.join(',')}</output>
    </>
  );
}

const ids = () => screen.getByLabelText('ids').textContent;

describe('SelecaoEmModal', () => {
  it('abre uma janela própria em vez de esticar o campo, e fecha com Concluir', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host />);

    expect(screen.queryByRole('dialog', { name: 'Projetos da linha 1' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Projetos da linha 1' }));
    const janela = screen.getByRole('dialog', { name: 'Projetos da linha 1' });
    expect(within(janela).getAllByRole('checkbox')).toHaveLength(3);

    await user.click(within(janela).getByRole('button', { name: 'Concluir' }));
    expect(screen.queryByRole('dialog', { name: 'Projetos da linha 1' })).toBeNull();
  });

  it('marca e desmarca na hora, mostra a contagem no botão e limpa tudo', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host />);
    await user.click(screen.getByRole('button', { name: 'Projetos da linha 1' }));
    const janela = screen.getByRole('dialog', { name: 'Projetos da linha 1' });

    await user.click(within(janela).getByLabelText('PRJ-1 — Esteira'));
    await user.click(within(janela).getByLabelText('PRJ-3 — Visão'));
    expect(ids()).toBe('1,3');
    await user.click(within(janela).getByLabelText('PRJ-1 — Esteira'));
    expect(ids()).toBe('3');

    await user.click(within(janela).getByRole('button', { name: 'Limpar' }));
    expect(ids()).toBe('');
  });

  it('busca sem diferenciar maiúsculas e acentos', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host />);
    await user.click(screen.getByRole('button', { name: 'Projetos da linha 1' }));
    const janela = screen.getByRole('dialog', { name: 'Projetos da linha 1' });

    await user.type(within(janela).getByLabelText('Buscar projeto'), 'ROBO');

    expect(within(janela).getAllByRole('checkbox')).toHaveLength(1);
    expect(within(janela).getByLabelText('PRJ-2 — Robô')).toBeInTheDocument();
  });

  it('dentro de um modal, a janela é desenhada DENTRO dele (fora, o <body> ficaria atrás)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host dentroDeModal />);
    await user.click(screen.getByRole('button', { name: 'Projetos da linha 1' }));

    const janela = screen.getByRole('dialog', { name: 'Projetos da linha 1' });
    expect(janela.parentElement?.tagName).toBe('DIALOG');
  });
});
