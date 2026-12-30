import { describe, expect, it } from "vitest";
import { aplicarDelta, localAceitaSaldo, resolverDestino, resolverLocalDoItem, somaBate, textoDeExibicao, TEXTO_MAX_LOCALIZACAO, type LocalParaResolver } from "./endereco";

const local = (id: number, nome: string, paiId: number | null = null, extra: Partial<LocalParaResolver> = {}): LocalParaResolver => ({
  id,
  nome,
  paiId,
  ativo: true,
  sistema: false,
  ...extra,
});

/** Laboratório (1) > Armário A (2) > Gaveta 3 (3); Oficina (4) > Armário A (5) > Gaveta 3 (6); Sem endereço (7, sistema). */
const ARVORE: LocalParaResolver[] = [
  local(1, "Laboratório"),
  local(2, "Armário A", 1),
  local(3, "Gaveta 3", 2),
  local(4, "Oficina"),
  local(5, "Armário A", 4),
  local(6, "Gaveta 3", 5),
  local(7, "Sem endereço", null, { sistema: true }),
  local(9, "Almoxarifado"),
];

describe("resolverDestino", () => {
  it("usa o local da linha atual do item", () => {
    expect(resolverDestino({ enderecoAtual: { localizacaoId: 7 }, semEnderecoId: 99 })).toBe(7);
  });

  it("sem linha de endereço, o saldo cai no Sem endereço", () => {
    expect(resolverDestino({ enderecoAtual: null, semEnderecoId: 99 })).toBe(99);
  });
});

describe("aplicarDelta", () => {
  it("soma a entrada ao saldo do endereço", () => {
    expect(aplicarDelta({ quantidade: 10, volume: 2 }, { quantidade: 5, volume: 1 })).toEqual({ ok: true, quantidade: 15, volume: 3 });
  });

  it("subtrai a saída do saldo do endereço", () => {
    expect(aplicarDelta({ quantidade: 10, volume: 2 }, { quantidade: -4, volume: -0.5 })).toEqual({ ok: true, quantidade: 6, volume: 1.5 });
  });

  it("sem linha, a entrada cria o saldo a partir de zero", () => {
    expect(aplicarDelta(null, { quantidade: 3, volume: 0 })).toEqual({ ok: true, quantidade: 3, volume: 0 });
  });

  it("recusa saída maior que o saldo da quantidade e nunca devolve negativo", () => {
    const r = aplicarDelta({ quantidade: 2, volume: 5 }, { quantidade: -3, volume: 0 });
    expect(r).toEqual({ ok: false, codigo: "SALDO_POR_ENDERECO_DIVERGENTE", quantidadeNoEndereco: 2, volumeNoEndereco: 5 });
  });

  it("recusa saída maior que o saldo do volume", () => {
    const r = aplicarDelta({ quantidade: 10, volume: 1 }, { quantidade: -1, volume: -1.001 });
    expect(r.ok).toBe(false);
  });

  it("sem linha, uma saída é recusada (saldo zero)", () => {
    const r = aplicarDelta(null, { quantidade: -1, volume: 0 });
    expect(r).toEqual({ ok: false, codigo: "SALDO_POR_ENDERECO_DIVERGENTE", quantidadeNoEndereco: 0, volumeNoEndereco: 0 });
  });

  it("trata 0.1 + 0.2 como 0.3 e mantém 3 casas no volume", () => {
    expect(aplicarDelta({ quantidade: 0.1, volume: 1.005 }, { quantidade: 0.2, volume: 0.001 })).toEqual({ ok: true, quantidade: 0.3, volume: 1.006 });
  });

  it("aceita zerar o saldo exatamente", () => {
    expect(aplicarDelta({ quantidade: 0.3, volume: 0 }, { quantidade: -0.3, volume: 0 })).toEqual({ ok: true, quantidade: 0, volume: 0 });
  });

  it("aceita delta zero", () => {
    expect(aplicarDelta({ quantidade: 4, volume: 1 }, { quantidade: 0, volume: 0 })).toEqual({ ok: true, quantidade: 4, volume: 1 });
  });
});

describe("somaBate", () => {
  it("é verdadeira quando as linhas somam o item em 3 casas", () => {
    expect(somaBate({ quantidade: 0.3, volume: 3 }, [{ quantidade: 0.1, volume: 1 }, { quantidade: 0.2, volume: 2 }])).toBe(true);
  });

  it("é falsa para diferença de 0.001 na quantidade ou no volume", () => {
    expect(somaBate({ quantidade: 5, volume: 1 }, [{ quantidade: 4.999, volume: 1 }])).toBe(false);
    expect(somaBate({ quantidade: 5, volume: 1 }, [{ quantidade: 5, volume: 1.001 }])).toBe(false);
  });

  it("item zerado sem linhas bate", () => {
    expect(somaBate({ quantidade: 0, volume: 0 }, [])).toBe(true);
  });

  it("item com saldo e sem linhas não bate", () => {
    expect(somaBate({ quantidade: 1, volume: 0 }, [])).toBe(false);
  });
});

describe("textoDeExibicao", () => {
  it("é o caminho com ' > ' entre os nomes", () => {
    expect(textoDeExibicao(["Estante", "Andar 1", "Gaveta 1"], false)).toBe("Estante > Andar 1 > Gaveta 1");
  });

  it("raiz é só o nome", () => {
    expect(textoDeExibicao(["Laboratório"], false)).toBe("Laboratório");
  });

  it("Sem endereço não tem texto", () => {
    expect(textoDeExibicao(["Sem endereço"], true)).toBeNull();
  });

  it("passando de 120 caracteres, corta do começo com '... > ' e termina no próprio local", () => {
    const longo = ["A".repeat(60), "B".repeat(60), "C".repeat(30), "Gaveta Final"];
    const texto = textoDeExibicao(longo, false) as string;
    expect(texto.length).toBe(TEXTO_MAX_LOCALIZACAO);
    expect(texto.startsWith("... > ")).toBe(true);
    expect(texto.endsWith("Gaveta Final")).toBe(true);
  });

  it("com exatamente 120 caracteres não corta", () => {
    const nome = "N".repeat(120);
    expect(textoDeExibicao([nome], false)).toBe(nome);
  });

  it("só usa caracteres que o banco Latin1 grava (sem reticências tipográficas)", () => {
    const texto = textoDeExibicao(["X".repeat(200)], false) as string;
    expect(texto).not.toContain("…");
  });
});

describe("resolverLocalDoItem", () => {
  it("sem local informado (nem id nem texto), não há o que resolver", () => {
    expect(resolverLocalDoItem({}, ARVORE)).toEqual({ ok: true, informado: false });
  });

  it("localizacaoId nulo informado limpa o local (vai para o Sem endereço)", () => {
    expect(resolverLocalDoItem({ localizacaoId: null }, ARVORE)).toEqual({ ok: true, informado: true, localizacaoId: null });
  });

  it("localizacaoId de um local ativo, folha e que não é de sistema vale", () => {
    expect(resolverLocalDoItem({ localizacaoId: 3 }, ARVORE)).toEqual({ ok: true, informado: true, localizacaoId: 3 });
  });

  it("recusa id inexistente, inativo, de sistema e local com filhos ativos, cada um com a sua mensagem", () => {
    const arvore = [...ARVORE, local(8, "Velho", 1, { ativo: false })];
    const inexistente = resolverLocalDoItem({ localizacaoId: 999 }, arvore);
    const inativo = resolverLocalDoItem({ localizacaoId: 8 }, arvore);
    const sistema = resolverLocalDoItem({ localizacaoId: 7 }, arvore);
    const comFilhos = resolverLocalDoItem({ localizacaoId: 1 }, arvore);
    for (const r of [inexistente, inativo, sistema, comFilhos]) {
      expect(r).toMatchObject({ ok: false, codigo: "LOCALIZACAO_INVALIDA" });
    }
    const mensagens = [inexistente, inativo, sistema, comFilhos].map((r) => (r.ok ? "" : r.mensagem));
    expect(new Set(mensagens).size).toBe(4);
    expect(mensagens[1]).toContain("Velho");
    expect(mensagens[3]).toContain("Laboratório");
  });

  it("o id vence quando vêm o id e o texto", () => {
    expect(resolverLocalDoItem({ localizacaoId: 3, localizacao: "Oficina" }, ARVORE)).toEqual({ ok: true, informado: true, localizacaoId: 3 });
  });

  it("texto vazio ou só espaços limpa o local", () => {
    expect(resolverLocalDoItem({ localizacao: "   " }, ARVORE)).toEqual({ ok: true, informado: true, localizacaoId: null });
    expect(resolverLocalDoItem({ localizacao: null }, ARVORE)).toEqual({ ok: true, informado: true, localizacaoId: null });
  });

  it("texto com o nome de um único local resolve, sem diferenciar caixa nem espaços nas pontas", () => {
    expect(resolverLocalDoItem({ localizacao: "  ALMOXARIFADO " }, ARVORE)).toEqual({ ok: true, informado: true, localizacaoId: 9 });
  });

  it("texto com o caminho completo resolve entre nomes repetidos em pais diferentes", () => {
    expect(resolverLocalDoItem({ localizacao: "Laboratório > Armário A > Gaveta 3" }, ARVORE)).toEqual({ ok: true, informado: true, localizacaoId: 3 });
    expect(resolverLocalDoItem({ localizacao: "oficina>armário a>gaveta 3" }, ARVORE)).toEqual({ ok: true, informado: true, localizacaoId: 6 });
  });

  it("texto com um nome que existe em dois lugares é ambíguo e a mensagem ensina o caminho completo", () => {
    const r = resolverLocalDoItem({ localizacao: "Gaveta 3" }, ARVORE);
    expect(r).toMatchObject({ ok: false, codigo: "LOCALIZACAO_AMBIGUA" });
    expect(r.ok ? "" : r.mensagem).toContain("caminho completo");
  });

  it("nome repetido entre um ativo e um inativo não é ambíguo: vale o ativo", () => {
    const arvore = [local(1, "Depósito"), local(2, "Depósito", null, { ativo: false })];
    expect(resolverLocalDoItem({ localizacao: "Depósito" }, arvore)).toEqual({ ok: true, informado: true, localizacaoId: 1 });
  });

  it("texto que não corresponde a nenhum local é inexistente", () => {
    expect(resolverLocalDoItem({ localizacao: "Prateleira Fantasma" }, ARVORE)).toMatchObject({ ok: false, codigo: "LOCALIZACAO_INEXISTENTE" });
    expect(resolverLocalDoItem({ localizacao: "Laboratório > Gaveta 3" }, ARVORE)).toMatchObject({ ok: false, codigo: "LOCALIZACAO_INEXISTENTE" });
  });

  it("texto que casa só com local inativo, de sistema ou com filhos é recusado como inválido", () => {
    expect(resolverLocalDoItem({ localizacao: "Sem endereço" }, ARVORE)).toMatchObject({ ok: false, codigo: "LOCALIZACAO_INVALIDA" });
    expect(resolverLocalDoItem({ localizacao: "Laboratório" }, ARVORE)).toMatchObject({ ok: false, codigo: "LOCALIZACAO_INVALIDA" });
    const arvore = [local(1, "Velho", null, { ativo: false })];
    expect(resolverLocalDoItem({ localizacao: "Velho" }, arvore)).toMatchObject({ ok: false, codigo: "LOCALIZACAO_INVALIDA" });
  });
});

describe("local que aceita saldo (endereço atual do item)", () => {
  it("aceita saldo o local ativo e sem locais ativos dentro; o de sistema também (é folha ativa)", () => {
    expect(localAceitaSaldo({ ativo: true, temFilhosAtivos: false })).toBe(true);
  });

  it("não aceita o local inativo nem o que tem locais ativos dentro", () => {
    expect(localAceitaSaldo({ ativo: false, temFilhosAtivos: false })).toBe(false);
    expect(localAceitaSaldo({ ativo: true, temFilhosAtivos: true })).toBe(false);
  });

  it("resolverDestino manda o saldo para o Sem endereço quando o local da linha atual não aceita saldo", () => {
    expect(resolverDestino({ enderecoAtual: { localizacaoId: 7, aceitaSaldo: false }, semEnderecoId: 99 })).toBe(99);
    expect(resolverDestino({ enderecoAtual: { localizacaoId: 7, aceitaSaldo: true }, semEnderecoId: 99 })).toBe(7);
    expect(resolverDestino({ enderecoAtual: { localizacaoId: 7 }, semEnderecoId: 99 })).toBe(7);
  });
});
