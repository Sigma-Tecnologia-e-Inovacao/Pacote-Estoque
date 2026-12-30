import type { EnderecoDoItem } from "@/lib/server/repositorios/item-enderecos";

/** Um endereço do item na resposta de `GET /v1/itens/{id}/enderecos`. */
export const dtoDeEnderecoDoItem = (e: EnderecoDoItem) => ({
  localizacaoId: e.localizacaoId,
  codigo: e.codigo,
  nome: e.nome,
  caminho: e.caminho,
  sistema: e.sistema,
  quantidade: e.quantidade,
  volume: e.volume,
});

export const dtoDaListaDeEnderecos = (enderecos: EnderecoDoItem[]) => ({ itens: enderecos.map(dtoDeEnderecoDoItem) });
