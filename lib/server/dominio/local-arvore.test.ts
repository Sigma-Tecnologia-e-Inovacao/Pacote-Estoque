import { describe, expect, it } from "vitest";
import { type LocalDoCadastro, filtrarLocais, montarArvore, visoesDosLocais } from "./local-arvore";

const local = (id: number, nome: string, paiId: number | null, extra: Partial<LocalDoCadastro> = {}): LocalDoCadastro => ({
  id,
  nome,
  paiId,
  codigo: `END-${String(id).padStart(4, "0")}`,
  ativo: true,
  sistema: false,
  localTipoId: null,
  tipoNome: null,
  descricao: null,
  usos: { itens: 0, movimentacoes: 0 },
  ...extra,
});

describe("visoesDosLocais", () => {
  it("monta o caminho com ' > ' e diz se há filhos ATIVOS", () => {
    const v = visoesDosLocais([
      local(1, "Armário A", null),
      local(2, "Gaveta 3", 1),
      local(3, "Caixa", 2, { ativo: false }),
      local(4, "Solto", null),
    ]);
    const porId = new Map(v.map((x) => [x.id, x]));
    expect(porId.get(2)?.caminho).toBe("Armário A > Gaveta 3");
    expect(porId.get(3)?.caminho).toBe("Armário A > Gaveta 3 > Caixa");
    expect(porId.get(1)?.temFilhosAtivos).toBe(true);
    expect(porId.get(2)?.temFilhosAtivos).toBe(false); // o único filho está inativo
    expect(porId.get(4)).toMatchObject({ caminho: "Solto", temFilhosAtivos: false });
  });

  it("dado quebrado (pai ausente ou ciclo) não trava: o caminho para onde der", () => {
    const v = visoesDosLocais([local(1, "A", 2), local(2, "B", 1), local(3, "C", 99)]);
    expect(v.find((x) => x.id === 3)?.caminho).toBe("C");
    expect(v.find((x) => x.id === 1)?.caminho.endsWith("A")).toBe(true);
  });
});

describe("montarArvore", () => {
  const base = [
    local(1, "beta", null),
    local(2, "Alfa", null),
    local(3, "zeta", 2),
    local(4, "Delta", 2),
    local(5, "Velho", 2, { ativo: false }),
    local(6, "Neto", 4),
    local(7, "Órfão", 99),
  ];

  it("só raízes no primeiro nível, filhos aninhados e ordenados por nome sem diferenciar maiúsculas", () => {
    const arvore = montarArvore(visoesDosLocais(base), { incluirInativos: false });
    expect(arvore.map((n) => n.nome)).toEqual(["Alfa", "beta", "Órfão"]);
    const alfa = arvore[0];
    expect(alfa.filhos.map((n) => n.nome)).toEqual(["Delta", "zeta"]);
    expect(alfa.filhos[0].filhos.map((n) => n.nome)).toEqual(["Neto"]);
    expect(alfa.filhos[0].filhos[0].filhos).toEqual([]);
    expect(alfa.caminho).toBe("Alfa");
    expect(alfa.filhos[0].filhos[0].caminho).toBe("Alfa > Delta > Neto");
  });

  it("sem incluirInativos esconde o inativo (e o que estiver abaixo dele); com, mostra", () => {
    const sem = montarArvore(visoesDosLocais(base), { incluirInativos: false });
    expect(sem[0].filhos.map((n) => n.nome)).not.toContain("Velho");
    const com = montarArvore(visoesDosLocais(base), { incluirInativos: true });
    expect(com[0].filhos.map((n) => n.nome)).toEqual(["Delta", "Velho", "zeta"]);
    const paiInativo = montarArvore(visoesDosLocais([local(1, "P", null, { ativo: false }), local(2, "F", 1)]), { incluirInativos: false });
    expect(paiInativo).toEqual([]);
  });

  it("ciclo em dado quebrado não entra em laço: os nós do ciclo aparecem uma vez, como raízes", () => {
    const arvore = montarArvore(visoesDosLocais([local(1, "A", 2), local(2, "B", 1)]), { incluirInativos: true });
    const ids: number[] = [];
    const visitar = (ns: typeof arvore) => ns.forEach((n) => (ids.push(n.id), visitar(n.filhos)));
    visitar(arvore);
    expect(ids.sort()).toEqual([1, 2]);
  });
});

describe("filtrarLocais", () => {
  const v = visoesDosLocais([local(1, "Ação Rápida", null), local(2, "Outro", null, { ativo: false }), local(3, "Gaveta", 1, { codigo: "PRT-0012" })]);

  it("filtra por ativo e por busca sem acento e sem diferenciar maiúsculas (no nome e no código)", () => {
    expect(filtrarLocais(v, { ativo: true }).map((l) => l.id)).toEqual([1, 3]);
    expect(filtrarLocais(v, { ativo: false }).map((l) => l.id)).toEqual([2]);
    expect(filtrarLocais(v, { busca: "acao" }).map((l) => l.id)).toEqual([1]);
    expect(filtrarLocais(v, { busca: "prt-00" }).map((l) => l.id)).toEqual([3]);
    expect(filtrarLocais(v, {}).map((l) => l.id)).toEqual([1, 3, 2]);
  });

  it("ordena por nome sem diferenciar maiúsculas", () => {
    expect(filtrarLocais(visoesDosLocais([local(1, "b", null), local(2, "A", null)]), {}).map((l) => l.nome)).toEqual(["A", "b"]);
  });
});
