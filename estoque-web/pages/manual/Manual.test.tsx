import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render';
import { Manual } from './Manual';

describe('Manual (Ajuda)', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = () => undefined;
  });

  it('shows the manual with an index built from its headings', () => {
    renderWithProviders(<Manual />, { route: '/ajuda' });

    const indice = screen.getByRole('navigation', {
      name: 'Índice do manual',
    });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Ajuda' }),
    ).toBeInTheDocument();
    expect(indice.querySelectorAll('a').length).toBeGreaterThan(10);
    expect(
      screen.getByRole('heading', { level: 1, name: '1. Visão geral' }),
    ).toBeInTheDocument();
  });

  it('jumps to the section when an index entry is clicked', async () => {
    const user = userEvent.setup();
    const rolou: string[] = [];
    Element.prototype.scrollIntoView = function () {
      rolou.push((this as HTMLElement).id);
    };
    renderWithProviders(<Manual />, { route: '/ajuda' });

    await user.click(screen.getByRole('link', { name: 'Perfis de acesso' }));

    expect(rolou).toContain('perfis-de-acesso');
  });

  it('prints the manual (or saves it as a PDF) from the browser', async () => {
    const user = userEvent.setup();
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderWithProviders(<Manual />, { route: '/ajuda' });

    await user.click(
      screen.getByRole('button', { name: 'Imprimir ou salvar em PDF' }),
    );

    expect(imprimir).toHaveBeenCalledTimes(1);
    imprimir.mockRestore();
  });

  it('explains the tree of locais (section 12.3) and lists it in the index', () => {
    renderWithProviders(<Manual />, { route: '/ajuda' });

    expect(
      screen.getByRole('heading', { level: 2, name: '12.3 Locais em árvore' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: '12.3 Locais em árvore' }),
    ).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/no mesmo nível da árvore/);
    expect(document.body.textContent).toMatch(/Onde está/);
    expect(document.body.textContent).toMatch(/Transferir:/);
    expect(document.body.textContent).toMatch(/Retirar de/);
    expect(document.body.textContent).toMatch(/Guardar em/);
    expect(document.body.textContent).toMatch(/Só histórico sem endereço/);
  });

  it('describes the Oracle setup, not the old Postgres one', () => {
    renderWithProviders(<Manual />, { route: '/ajuda' });

    expect(screen.getAllByText(/banco Oracle/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/Postgres|migration:run/);
  });
});
