import { describe, expect, it } from "vitest";
import { enderecosComSaldo, escolherEndereco, planejarTransferencia, textoDosEnderecos, TEXTO_MAX_LOCALIZACAO, type LinhaDeEndereco } from "./endereco";

const linha = (id: number, localizacaoId: number, quantidade: number, volume = 0): LinhaDeEndereco => ({ id, localizacaoId, quantidade, volume });

describe("escolherEndereco (de onde sai e onde entra o saldo)", () => {
  const duas = [linha(1, 10, 5), linha(2, 20, 7)];

  it("saída sem endereço informado com uma linha usa a própria linha", () => {
    expect(escolherEndereco([linha(1, 10, 5)], { sentido: "saida" })).toEqual({ ok: true, localizacaoId: 10 });
  });

  it("saída sem endereço informado e sem linha deixa o repositório decidir (Sem endereço)", () => {
    expect(escolherEndereco([], { sentido: "saida" })).toEqual({ ok: true, localizacaoId: null });
  });

  it("saída sem endereço informado com mais de uma linha exige o endereço", () => {
    expect(escolherEndereco(duas, { sentido: "saida" })).toEqual({ ok: false, motivo: "ENDERECO_OBRIGATORIO" });
  });

  it("saída de um endereço informado onde o item não tem saldo é recusada", () => {
    expect(escolherEndereco(duas, { sentido: "saida", localizacaoId: 30 })).toEqual({ ok: false, motivo: "ENDERECO_SEM_SALDO" });
    expect(escolherEndereco([linha(1, 10, 0)], { sentido: "saida", localizacaoId: 10 })).toEqual({ ok: false, motivo: "ENDERECO_SEM_SALDO" });
  });

  it("saída de um endereço informado onde o item tem saldo usa esse endereço", () => {
    expect(escolherEndereco(duas, { sentido: "saida", localizacaoId: 20 })).toEqual({ ok: true, localizacaoId: 20 });
  });

  it("entrada com endereço informado vai para ele, existindo linha ou não", () => {
    expect(escolherEndereco(duas, { sentido: "entrada", localizacaoId: 30 })).toEqual({ ok: true, localizacaoId: 30 });
  });

  it("entrada sem endereço informado usa a linha única; com várias linhas, a de maior saldo", () => {
    expect(escolherEndereco([linha(1, 10, 5)], { sentido: "entrada" })).toEqual({ ok: true, localizacaoId: 10 });
    expect(escolherEndereco(duas, { sentido: "entrada" })).toEqual({ ok: true, localizacaoId: 20 });
    expect(escolherEndereco([], { sentido: "entrada" })).toEqual({ ok: true, localizacaoId: null });
  });

  it("linhas zeradas não contam como saldo", () => {
    expect(escolherEndereco([linha(1, 10, 0), linha(2, 20, 4)], { sentido: "saida" })).toEqual({ ok: true, localizacaoId: 20 });
  });
});

describe("planejarTransferencia", () => {
  const linhas = [linha(1, 10, 5, 2), linha(2, 20, 7, 1)];
  const base = { origemId: 10, destinoId: 20, quantidade: 2, volume: 0, possuiNp: false };

  it("aceita parte do saldo da origem, e também todo ele", () => {
    expect(planejarTransferencia(linhas, base)).toEqual({ ok: true });
    expect(planejarTransferencia(linhas, { ...base, quantidade: 5, volume: 2 })).toEqual({ ok: true });
  });

  it("recusa origem igual ao destino", () => {
    expect(planejarTransferencia(linhas, { ...base, destinoId: 10 })).toEqual({ ok: false, motivo: "MESMO_ENDERECO" });
  });

  it("recusa mais do que a origem tem e informa o que ela tem", () => {
    expect(planejarTransferencia(linhas, { ...base, quantidade: 6 })).toEqual({
      ok: false,
      motivo: "ORIGEM_SEM_SALDO",
      quantidadeNaOrigem: 5,
      volumeNaOrigem: 2,
    });
  });

  it("recusa volume maior que o da origem", () => {
    expect(planejarTransferencia(linhas, { ...base, volume: 2.5 })).toMatchObject({ ok: false, motivo: "ORIGEM_SEM_SALDO" });
  });

  it("origem sem linha tem saldo zero", () => {
    expect(planejarTransferencia(linhas, { ...base, origemId: 99 })).toEqual({
      ok: false,
      motivo: "ORIGEM_SEM_SALDO",
      quantidadeNaOrigem: 0,
      volumeNaOrigem: 0,
    });
  });

  it("item com patrimônio não se divide: só se move inteiro", () => {
    const np = [linha(1, 10, 1)];
    expect(planejarTransferencia(np, { ...base, quantidade: 1, possuiNp: true })).toEqual({ ok: true });
    expect(planejarTransferencia([linha(1, 10, 1), linha(2, 20, 1)], { ...base, quantidade: 1, possuiNp: true })).toEqual({ ok: false, motivo: "NP_INDIVISIVEL" });
  });

  it("a fração é comparada em 3 casas (0,1 + 0,2 cabe em 0,3)", () => {
    const frac = [linha(1, 10, 0.1 + 0.2)];
    expect(planejarTransferencia(frac, { ...base, quantidade: 0.3 })).toEqual({ ok: true });
  });
});

describe("enderecosComSaldo", () => {
  it("devolve só as linhas com saldo, da maior quantidade para a menor, e o menor local no empate", () => {
    const r = enderecosComSaldo([linha(1, 30, 3), linha(2, 10, 3), linha(3, 20, 9), linha(4, 40, 0, 0)]);
    expect(r.map((l) => l.localizacaoId)).toEqual([20, 10, 30]);
  });

  it("linha só com volume também conta", () => {
    expect(enderecosComSaldo([linha(1, 10, 0, 2)]).map((l) => l.localizacaoId)).toEqual([10]);
  });
});

describe("textoDosEnderecos (o texto do local do item lista todos os locais)", () => {
  const a = { caminho: ["Estante", "Andar 1", "Gaveta 1"], semEndereco: false };
  const b = { caminho: ["Estante", "Andar 2", "Gaveta 3"], semEndereco: false };
  const sem = { caminho: ["Sem endereço"], semEndereco: true };

  it("sem nenhum endereço com saldo não há texto", () => {
    expect(textoDosEnderecos([])).toBeNull();
  });

  it("um endereço é o caminho dele; o Sem endereço sozinho não tem texto", () => {
    expect(textoDosEnderecos([a])).toBe("Estante > Andar 1 > Gaveta 1");
    expect(textoDosEnderecos([sem])).toBeNull();
  });

  it("vários endereços ficam separados por ponto e vírgula, na ordem recebida; o Sem endereço aparece pelo nome", () => {
    expect(textoDosEnderecos([a, b])).toBe("Estante > Andar 1 > Gaveta 1; Estante > Andar 2 > Gaveta 3");
    expect(textoDosEnderecos([a, sem])).toBe("Estante > Andar 1 > Gaveta 1; Sem endereço");
  });

  it("passando de 120 caracteres corta o fim com reticências em pontos e mantém o início", () => {
    const longo = { caminho: ["X".repeat(60), "Y".repeat(60)], semEndereco: false };
    const texto = textoDosEnderecos([a, longo, b]) as string;
    expect(texto.length).toBeLessThanOrEqual(TEXTO_MAX_LOCALIZACAO);
    expect(texto.startsWith("Estante > Andar 1 > Gaveta 1; ")).toBe(true);
    expect(texto.endsWith("...")).toBe(true);
  });
});
