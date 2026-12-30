import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import { makeUsuario } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Usuarios } from './Usuarios';

const api = vi.hoisted(() => ({
  usuariosApi: {
    usuariosControllerFindAll: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const baixar = vi.hoisted(() => vi.fn());
vi.mock('../../lib/exportar', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/exportar')>()),
  baixarArquivo: baixar,
}));

const textoDe = (blob: Blob) =>
  new Promise<string>(resolve => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.readAsText(blob);
  });

const USUARIOS = [
  makeUsuario({
    id: 1,
    nome: 'Carla',
    profissao: 'Técnica',
    perfil: Perfil.Editor,
  }),
  makeUsuario({ id: 2, nome: 'Ana', profissao: null, perfil: Perfil.Admin }),
  makeUsuario({
    id: 3,
    nome: 'Bruno',
    profissao: 'Analista',
    perfil: Perfil.Visualizador,
    ativo: false,
  }),
];

const nomes = () =>
  within(screen.getByRole('table', { name: 'Usuários' }))
    .getAllByRole('row')
    .slice(1)
    .map(l => within(l).getAllByRole('cell')[0].textContent);

const cabecalho = (nome: string) =>
  screen.getByRole('columnheader', { name: nome });

describe('Usuários: ordenação e exportação', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.usuariosApi.usuariosControllerFindAll.mockResolvedValue(USUARIOS);
  });

  it('sorts by a header: ascending, descending, none, with aria-sort', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Usuarios />, { route: '/usuarios' });
    await screen.findByText('Carla');
    expect(nomes()).toEqual(['Carla', 'Ana', 'Bruno']);

    await user.click(within(cabecalho('Nome')).getByRole('button'));
    expect(cabecalho('Nome')).toHaveAttribute('aria-sort', 'ascending');
    expect(nomes()).toEqual(['Ana', 'Bruno', 'Carla']);

    await user.click(within(cabecalho('Nome')).getByRole('button'));
    expect(cabecalho('Nome')).toHaveAttribute('aria-sort', 'descending');
    expect(nomes()).toEqual(['Carla', 'Bruno', 'Ana']);

    await user.click(within(cabecalho('Nome')).getByRole('button'));
    expect(cabecalho('Nome')).toHaveAttribute('aria-sort', 'none');
    expect(nomes()).toEqual(['Carla', 'Ana', 'Bruno']);
  });

  it('empty values (no profession) always go last', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Usuarios />, { route: '/usuarios' });
    await screen.findByText('Carla');

    await user.click(within(cabecalho('Profissão')).getByRole('button'));
    expect(nomes()).toEqual(['Bruno', 'Carla', 'Ana']);
    await user.click(within(cabecalho('Profissão')).getByRole('button'));
    expect(nomes()).toEqual(['Carla', 'Bruno', 'Ana']);
  });

  it('exports the list in the order on screen, with readable values', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Usuarios />, { route: '/usuarios' });
    await screen.findByText('Carla');
    await user.click(within(cabecalho('Nome')).getByRole('button'));

    await user.click(screen.getByRole('button', { name: /Exportar/ }));
    await user.click(await screen.findByRole('menuitem', { name: /CSV/ }));

    await waitFor(() => expect(baixar).toHaveBeenCalledTimes(1));
    const [blob, nome] = baixar.mock.calls[0];
    expect(nome).toMatch(/^usuarios-\d{4}-\d{2}-\d{2}\.csv$/);
    const linhas = (await textoDe(blob)).trim().split('\r\n');
    expect(linhas[0]).toBe('Nome;Profissão;Perfil;E-mail;Situação');
    expect(linhas.slice(1).map(l => l.split(';')[0])).toEqual([
      'Ana',
      'Bruno',
      'Carla',
    ]);
    expect(linhas[1]).toBe('Ana;;Admin;bruno@empresa.com.br;Ativo');
    expect(linhas[2]).toContain(';Inativo');
  });
});
