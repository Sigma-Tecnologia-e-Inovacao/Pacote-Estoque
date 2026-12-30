import { screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';

type Usuario = ReturnType<typeof userEvent.setup>;

/** O nome de cada local à vista na árvore aberta. */
export const nomesDaArvore = (): Array<string | null | undefined> =>
  screen.queryAllByRole('treeitem').map(el => el.querySelector('.app-arvore__nome')?.textContent);

/** A linha da árvore com esse nome (a primeira, se o nome se repete em pais diferentes). */
export const linhaDaArvore = (nome: string): HTMLElement => {
  const achada = screen.getAllByRole('treeitem').find(el => el.querySelector('.app-arvore__nome')?.textContent === nome);
  if (!achada) throw new Error(`Sem linha "${nome}" na árvore`);
  return achada;
};

/**
 * Escolhe um local pelo seletor em árvore, como a pessoa faz: abre o campo, expande cada local do caminho (se ainda
 * estiver fechado) e clica no último. `caminho` são os NOMES, do local de cima até o escolhido.
 */
export async function escolherLocal(user: Usuario, campo: RegExp | string, caminho: string[]): Promise<void> {
  await user.click(screen.getByRole('combobox', { name: campo }));
  await screen.findByRole('tree');
  for (const nome of caminho.slice(0, -1)) {
    const seta = screen.queryByRole('button', { name: `Expandir ${nome}` });
    if (seta) await user.click(seta);
  }
  await user.click(linhaDaArvore(caminho.at(-1) as string));
}
