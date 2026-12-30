import { naoEncontrado } from "@/lib/server/erros/http";
import type { EnderecoDoItem } from "@/lib/server/repositorios/item-enderecos";

/**
 * "Onde está" o item: os endereços que têm saldo dele (a soma é a quantidade e o volume do item). Só leitura,
 * qualquer perfil logado. Mover saldo entre endereços é da etapa seguinte.
 */
export interface DepsDeEnderecosDoItem {
  itemExiste: (itemId: number) => Promise<boolean>;
  listarEnderecos: (itemId: number) => Promise<EnderecoDoItem[]>;
}

export async function enderecosDoItem(deps: DepsDeEnderecosDoItem, itemId: number): Promise<EnderecoDoItem[]> {
  if (!(await deps.itemExiste(itemId))) throw naoEncontrado(`Item "${itemId}" não encontrado.`);
  return deps.listarEnderecos(itemId);
}
