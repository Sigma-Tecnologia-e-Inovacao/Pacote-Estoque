import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import type { EnderecoDoItem } from "@/lib/server/repositorios/item-enderecos";
import { enderecosDoItem } from "./item-enderecos";

const endereco = (extra: Partial<EnderecoDoItem> = {}): EnderecoDoItem => ({
  id: 1,
  localizacaoId: 10,
  quantidade: 5,
  volume: 2,
  codigo: "END-0010",
  nome: "Gaveta 1",
  caminho: "Estante > Andar 1 > Gaveta 1",
  sistema: false,
  ...extra,
});

function deps(itensExistentes: number[], porItem: Record<number, EnderecoDoItem[]>) {
  const chamadas: number[] = [];
  return {
    chamadas,
    deps: {
      itemExiste: async (id: number) => itensExistentes.includes(id),
      listarEnderecos: async (id: number) => {
        chamadas.push(id);
        return porItem[id] ?? [];
      },
    },
  };
}

describe("enderecosDoItem", () => {
  it("devolve os endereços com saldo do item, como o repositório os entrega", async () => {
    const lista = [endereco(), endereco({ id: 2, localizacaoId: 11, nome: "Sem endereço", caminho: "Sem endereço", sistema: true, codigo: "SEM-END", quantidade: 1, volume: 0 })];
    const { deps: d } = deps([7], { 7: lista });
    expect(await enderecosDoItem(d, 7)).toEqual(lista);
  });

  it("item sem saldo em nenhum endereço devolve lista vazia (não é erro)", async () => {
    const { deps: d } = deps([7], {});
    expect(await enderecosDoItem(d, 7)).toEqual([]);
  });

  it("item inexistente é 404 com a mensagem dos demais itens e não consulta os endereços", async () => {
    const { deps: d, chamadas } = deps([], {});
    const erro = await enderecosDoItem(d, 99).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroHttp);
    expect((erro as ErroHttp).status).toBe(404);
    expect(JSON.stringify((erro as ErroHttp).corpo)).toContain('Item \\"99\\" não encontrado.');
    expect(chamadas).toEqual([]);
  });
});
