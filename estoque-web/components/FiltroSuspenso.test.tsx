import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FiltroSuspenso } from './FiltroSuspenso';

const opcoes = [
  { value: '', label: 'Todos' },
  { value: 'DISPONIVEL', label: 'Disponível' },
  { value: 'EM_USO', label: 'Em uso' },
];

function simularCelular(ehCelular: boolean) {
  window.matchMedia = vi.fn().mockImplementation((consulta: string) => ({
    matches: ehCelular,
    media: consulta,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  // @ts-expect-error jsdom não define matchMedia; volta ao estado original
  delete window.matchMedia;
});

describe('FiltroSuspenso', () => {
  it('no desktop (sem matchMedia) mostra o grupo de opções do Segmented', () => {
    render(<FiltroSuspenso options={opcoes} value="" onChange={() => {}} ariaLabel="Filtrar por status" rotulo="Status" />);
    expect(screen.getByRole('radiogroup', { name: 'Filtrar por status' })).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('no celular mostra um botão com o filtro atual, e a lista começa fechada', () => {
    simularCelular(true);
    render(<FiltroSuspenso options={opcoes} value="" onChange={() => {}} ariaLabel="Filtrar por status" rotulo="Status" />);
    const botao = screen.getByRole('button', { name: /Status: Todos/ });
    expect(botao).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('tocar abre a lista; escolher uma opção chama onChange e fecha', async () => {
    simularCelular(true);
    const aoMudar = vi.fn();
    render(<FiltroSuspenso options={opcoes} value="" onChange={aoMudar} ariaLabel="Filtrar por status" rotulo="Status" />);
    await userEvent.click(screen.getByRole('button', { name: /Status: Todos/ }));
    expect(screen.getByRole('listbox', { name: 'Filtrar por status' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: 'Em uso' }));
    expect(aoMudar).toHaveBeenCalledWith('EM_USO');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('a opção atual vem marcada (aria-selected)', async () => {
    simularCelular(true);
    render(<FiltroSuspenso options={opcoes} value="EM_USO" onChange={() => {}} ariaLabel="Filtrar por status" rotulo="Status" />);
    await userEvent.click(screen.getByRole('button', { name: /Status: Em uso/ }));
    expect(screen.getByRole('option', { name: 'Em uso' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: 'Todos' })).toHaveAttribute('aria-selected', 'false');
  });

  it('Esc fecha a lista', async () => {
    simularCelular(true);
    render(<FiltroSuspenso options={opcoes} value="" onChange={() => {}} ariaLabel="Filtrar por status" rotulo="Status" />);
    await userEvent.click(screen.getByRole('button', { name: /Status: Todos/ }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('tocar fora fecha a lista sem mudar o filtro', async () => {
    simularCelular(true);
    const aoMudar = vi.fn();
    render(
      <div>
        <p>Fora</p>
        <FiltroSuspenso options={opcoes} value="" onChange={aoMudar} ariaLabel="Filtrar por status" rotulo="Status" />
      </div>,
    );
    await userEvent.click(screen.getByRole('button', { name: /Status: Todos/ }));
    await userEvent.click(screen.getByText('Fora'));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(aoMudar).not.toHaveBeenCalled();
  });
});

describe('FiltroSuspenso, teclado e foco', () => {
  it('ao abrir, o foco vai para a opção atual', async () => {
    simularCelular(true);
    render(<FiltroSuspenso options={opcoes} value="EM_USO" onChange={() => {}} ariaLabel="Filtrar por status" rotulo="Status" />);
    await userEvent.click(screen.getByRole('button', { name: /Status: Em uso/ }));
    expect(screen.getByRole('option', { name: 'Em uso' })).toHaveFocus();
  });

  it('as setas movem o foco entre as opções', async () => {
    simularCelular(true);
    render(<FiltroSuspenso options={opcoes} value="" onChange={() => {}} ariaLabel="Filtrar por status" rotulo="Status" />);
    await userEvent.click(screen.getByRole('button', { name: /Status: Todos/ }));
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Disponível' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(screen.getByRole('option', { name: 'Todos' })).toHaveFocus();
  });

  it('Enter escolhe, fecha e devolve o foco ao botão', async () => {
    simularCelular(true);
    const aoMudar = vi.fn();
    render(<FiltroSuspenso options={opcoes} value="" onChange={aoMudar} ariaLabel="Filtrar por status" rotulo="Status" />);
    await userEvent.click(screen.getByRole('button', { name: /Status: Todos/ }));
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(aoMudar).toHaveBeenCalledWith('DISPONIVEL');
    expect(screen.getByRole('button', { name: /Status/ })).toHaveFocus();
  });

  it('Esc fecha e devolve o foco ao botão', async () => {
    simularCelular(true);
    render(<FiltroSuspenso options={opcoes} value="" onChange={() => {}} ariaLabel="Filtrar por status" rotulo="Status" />);
    await userEvent.click(screen.getByRole('button', { name: /Status: Todos/ }));
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /Status: Todos/ })).toHaveFocus();
  });
});
