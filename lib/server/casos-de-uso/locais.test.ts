import { describe, expect, it } from "vitest";
import { CodigoImutavelError, DuplicidadeError, ReferenciaInvalidaError, ViolacaoCheckError } from "@/lib/server/db/erros-oracle";
import { ErroHttp } from "@/lib/server/erros/http";
import { montarMundoDeLocais } from "@/lib/server/testes/locais-em-memoria";
import {
  arvoreDeLocais,
  atualizarLocal,
  atualizarTipoDeLocal,
  criarLocal,
  criarTipoDeLocal,
  excluirLocal,
  listarLocais,
  listarTiposDeLocal,
  moverLocal,
  traduzirErroDeLocal,
} from "./locais";

async function erroDe(promessa: Promise<unknown>): Promise<ErroHttp> {
  try {
    await promessa;
  } catch (erro) {
    expect(erro).toBeInstanceOf(ErroHttp);
    return erro as ErroHttp;
  }
  throw new Error("deveria falhar");
}

const corpo = (e: ErroHttp) => e.corpo as { error: string; message: string };

describe("criarLocal", () => {
  it("só com nome: raiz, código END-<número> da sequência, formato plano completo e evento depois do sucesso", async () => {
    const m = montarMundoDeLocais();
    m.locais.sequencia = 12;
    const l = await criarLocal(m.deps, { nome: "Armário A" });
    expect(l).toMatchObject({ nome: "Armário A", codigo: "END-0012", paiId: null, localTipoId: null, tipoNome: null, caminho: "Armário A", temFilhosAtivos: false, sistema: false, descricao: null });
    expect(m.eventos.map((e) => e?.acao)).toEqual(["CRIACAO"]);
    expect(m.eventos[0]?.entidade).toBe("localizacao");
  });

  it("com tipo de sigla: <SIGLA>-<número>; tipo inexistente 404, inativo 422", async () => {
    const m = montarMundoDeLocais();
    const t = await criarTipoDeLocal(m.deps, { nome: "Prateleira", sigla: "prt" });
    m.locais.sequencia = 7;
    const l = await criarLocal(m.deps, { nome: "P1", tipoId: t.id });
    expect(l).toMatchObject({ codigo: "PRT-0007", localTipoId: t.id, tipoNome: "Prateleira" });
    const naoExiste = await erroDe(criarLocal(m.deps, { nome: "P2", tipoId: 999 }));
    expect(naoExiste.status).toBe(404);
    expect(corpo(naoExiste).error).toBe("LOCAL_TIPO_NAO_ENCONTRADO");
    await atualizarTipoDeLocal(m.deps, t.id, { ativo: false }, "ADMIN");
    const inativo = await erroDe(criarLocal(m.deps, { nome: "P3", tipoId: t.id }));
    expect(inativo.status).toBe(422);
    expect(corpo(inativo).error).toBe("LOCAL_TIPO_INATIVO");
  });

  it("nova tentativa quando o código sugerido colide em UK_LOC_CODIGO (sempre com o próximo número)", async () => {
    const m = montarMundoDeLocais();
    m.locais.sequencia = 3;
    m.locais.codigosOcupados.add("END-0003");
    m.locais.codigosOcupados.add("END-0004");
    expect((await criarLocal(m.deps, { nome: "A" })).codigo).toBe("END-0005");
  });

  it("desiste depois de algumas colisões seguidas (409 CODIGO_DUPLICADO, nunca 500)", async () => {
    const m = montarMundoDeLocais();
    for (let n = 1; n <= 50; n++) m.locais.codigosOcupados.add(`END-${String(n).padStart(4, "0")}`);
    const e = await erroDe(criarLocal(m.deps, { nome: "A" }));
    expect(e.status).toBe(409);
    expect(corpo(e).error).toBe("CODIGO_DUPLICADO");
    expect(m.eventos).toEqual([]);
  });

  it("código digitado: normalizado; END-<número> 422 CODIGO_RESERVADO; formato ruim 422; duplicado 409", async () => {
    const m = montarMundoDeLocais();
    expect((await criarLocal(m.deps, { nome: "A", codigo: " lab-01 " })).codigo).toBe("LAB-01");
    expect(corpo(await erroDe(criarLocal(m.deps, { nome: "B", codigo: "end-0042" }))).error).toBe("CODIGO_RESERVADO");
    const ruim = await erroDe(criarLocal(m.deps, { nome: "C", codigo: "a_b" }));
    expect(ruim.status).toBe(422);
    expect(corpo(ruim).error).toBe("CODIGO_INVALIDO");
    const dup = await erroDe(criarLocal(m.deps, { nome: "D", codigo: "LAB-01" }));
    expect(dup.status).toBe(409);
    expect(corpo(dup)).toMatchObject({ error: "CODIGO_DUPLICADO" });
  });

  it("nome repetido no MESMO pai (entre ativos, sem diferenciar caixa): 409 LOCALIZACAO_DUPLICADA", async () => {
    const m = montarMundoDeLocais();
    const p1 = await criarLocal(m.deps, { nome: "P1" });
    await criarLocal(m.deps, { nome: "Andar 1", paiId: p1.id });
    const e = await erroDe(criarLocal(m.deps, { nome: "andar 1", paiId: p1.id }));
    expect(e.status).toBe(409);
    expect(corpo(e)).toEqual({ error: "LOCALIZACAO_DUPLICADA", message: "Já existe um local com este nome no mesmo nível da árvore." });
    const raiz = await erroDe(criarLocal(m.deps, { nome: "p1" }));
    expect(corpo(raiz).error).toBe("LOCALIZACAO_DUPLICADA");
  });

  it("o mesmo nome em pais diferentes é permitido (nome único por pai)", async () => {
    const m = montarMundoDeLocais();
    const p1 = await criarLocal(m.deps, { nome: "P1" });
    const p2 = await criarLocal(m.deps, { nome: "P2" });
    const a = await criarLocal(m.deps, { nome: "Andar 1", paiId: p1.id });
    const b = await criarLocal(m.deps, { nome: "Andar 1", paiId: p2.id });
    expect(a.id).not.toBe(b.id);
    expect([a.caminho, b.caminho]).toEqual(["P1 > Andar 1", "P2 > Andar 1"]);
  });

  it("local inativo libera o nome: dá para criar outro igual, e reativar o antigo é recusado", async () => {
    const m = montarMundoDeLocais();
    const velho = await criarLocal(m.deps, { nome: "Depósito" });
    await atualizarLocal(m.deps, velho.id, { ativo: false }, "ADMIN");
    const novo = await criarLocal(m.deps, { nome: "Depósito" });
    expect(novo.id).not.toBe(velho.id);
    const e = await erroDe(atualizarLocal(m.deps, velho.id, { ativo: true }, "ADMIN"));
    expect([e.status, corpo(e).error]).toEqual([409, "LOCALIZACAO_DUPLICADA"]);
  });

  it("pai: inexistente, inativo, de sistema e com saldo são recusados (422)", async () => {
    const m = montarMundoDeLocais();
    const inativo = m.locais.inserir({ nome: "Inativo", ativo: false });
    const sistema = m.locais.inserir({ nome: "RECEB", sistema: true });
    const cheio = m.locais.inserir({ nome: "Cheio" });
    m.locais.comSaldo.add(cheio);
    for (const [paiId, codigo] of [
      [999, "PAI_INEXISTENTE"],
      [inativo, "PAI_INATIVO"],
      [sistema, "PAI_DE_SISTEMA"],
      [cheio, "PAI_COM_SALDO"],
    ] as const) {
      const e = await erroDe(criarLocal(m.deps, { nome: `F${paiId}`, paiId }));
      expect(e.status, codigo).toBe(422);
      expect(corpo(e).error).toBe(codigo);
      expect(corpo(e).message.length).toBeGreaterThan(10);
    }
  });

  it("descrição aparada; vazia vira null", async () => {
    const m = montarMundoDeLocais();
    expect((await criarLocal(m.deps, { nome: "A", descricao: "  perto  " })).descricao).toBe("perto");
    expect((await criarLocal(m.deps, { nome: "B", descricao: "   " })).descricao).toBeNull();
  });
});

describe("leitura", () => {
  it("lista plana com caminho e temFilhosAtivos, filtros ativo e busca; árvore só com raízes", async () => {
    const m = montarMundoDeLocais();
    const a = m.locais.inserir({ nome: "Armário A" });
    const g = m.locais.inserir({ nome: "Gaveta 3", paiId: a });
    m.locais.inserir({ nome: "Velha", paiId: a, ativo: false });
    const plano = await listarLocais(m.deps, {});
    expect(plano.find((l) => l.id === g)?.caminho).toBe("Armário A > Gaveta 3");
    expect(plano.find((l) => l.id === a)?.temFilhosAtivos).toBe(true);
    expect((await listarLocais(m.deps, { ativo: false })).map((l) => l.nome)).toEqual(["Velha"]);
    expect((await listarLocais(m.deps, { busca: "armario" })).map((l) => l.nome)).toEqual(["Armário A"]);
    const arvore = await arvoreDeLocais(m.deps, { incluirInativos: false });
    expect(arvore.map((n) => n.nome)).toEqual(["Armário A"]);
    expect(arvore[0].filhos.map((n) => n.nome)).toEqual(["Gaveta 3"]);
    expect((await arvoreDeLocais(m.deps, { incluirInativos: true }))[0].filhos).toHaveLength(2);
  });
});

describe("atualizarLocal", () => {
  it("Editor renomeia (texto nos itens acompanha) mas não inativa (403); Admin inativa", async () => {
    const m = montarMundoDeLocais();
    const l = await criarLocal(m.deps, { nome: "A" });
    const r = await atualizarLocal(m.deps, l.id, { nome: "A2", descricao: "x" }, "EDITOR");
    expect(r).toMatchObject({ nome: "A2", descricao: "x" });
    expect(m.locais.textosAtualizados).toEqual([[l.id]]);
    const e = await erroDe(atualizarLocal(m.deps, l.id, { ativo: false }, "EDITOR"));
    expect(e.status).toBe(403);
    expect((await atualizarLocal(m.deps, l.id, { ativo: false }, "ADMIN")).ativo).toBe(false);
    expect((await atualizarLocal(m.deps, l.id, { ativo: false }, "ADMIN")).ativo).toBe(false); // já inativo: nada a fazer
    expect((await atualizarLocal(m.deps, l.id, { ativo: true }, "ADMIN")).ativo).toBe(true);
  });

  it("inativar: com filhos ativos 422 LOCAL_COM_FILHOS_ATIVOS; com saldo 409 LOCAL_COM_SALDO; de sistema 422", async () => {
    const m = montarMundoDeLocais();
    const a = m.locais.inserir({ nome: "A" });
    const b = m.locais.inserir({ nome: "B", paiId: a });
    const s = m.locais.inserir({ nome: "SEM-END", sistema: true });
    m.locais.comSaldo.add(b);
    const filhos = await erroDe(atualizarLocal(m.deps, a, { ativo: false }, "ADMIN"));
    expect([filhos.status, corpo(filhos).error]).toEqual([422, "LOCAL_COM_FILHOS_ATIVOS"]);
    const saldo = await erroDe(atualizarLocal(m.deps, b, { ativo: false }, "ADMIN"));
    expect([saldo.status, corpo(saldo).error]).toEqual([409, "LOCAL_COM_SALDO"]);
    const sistema = await erroDe(atualizarLocal(m.deps, s, { ativo: false }, "ADMIN"));
    expect([sistema.status, corpo(sistema).error]).toEqual([422, "LOCAL_DE_SISTEMA"]);
    expect(corpo(await erroDe(atualizarLocal(m.deps, s, { nome: "Outro" }, "ADMIN"))).error).toBe("LOCAL_DE_SISTEMA");
  });

  it("reativar com pai inativo é recusado; tipo inexistente 404; 404 para local inexistente", async () => {
    const m = montarMundoDeLocais();
    const p = m.locais.inserir({ nome: "P", ativo: false });
    const f = m.locais.inserir({ nome: "F", paiId: p, ativo: false });
    expect(corpo(await erroDe(atualizarLocal(m.deps, f, { ativo: true }, "ADMIN"))).error).toBe("PAI_INATIVO");
    expect((await erroDe(atualizarLocal(m.deps, f, { tipoId: 999 }, "EDITOR"))).status).toBe(404);
    expect((await erroDe(atualizarLocal(m.deps, 999, { nome: "x" }, "ADMIN"))).status).toBe(404);
  });

  it("nome repetido 409; descrição e tipo limpam com null; evento só do que mudou", async () => {
    const m = montarMundoDeLocais();
    const t = await criarTipoDeLocal(m.deps, { nome: "Caixa" });
    await criarLocal(m.deps, { nome: "A" });
    const b = await criarLocal(m.deps, { nome: "B", tipoId: t.id, descricao: "d" });
    expect(corpo(await erroDe(atualizarLocal(m.deps, b.id, { nome: "a" }, "EDITOR"))).error).toBe("LOCALIZACAO_DUPLICADA");
    m.eventos.length = 0;
    const r = await atualizarLocal(m.deps, b.id, { tipoId: null, descricao: null }, "EDITOR");
    expect(r).toMatchObject({ localTipoId: null, tipoNome: null, descricao: null });
    expect(m.eventos).toHaveLength(1);
    expect(m.eventos[0]?.resumo).toBe("Descrição: de d para —; Tipo: de Caixa para —");
    await atualizarLocal(m.deps, b.id, { descricao: null }, "EDITOR");
    expect(m.eventos[1]).toBeNull(); // nada mudou: nada a registrar
  });
});

describe("moverLocal", () => {
  it("recusa descendente, o próprio, sem mudança, pai com saldo e local de sistema; move para a raiz e registra", async () => {
    const m = montarMundoDeLocais();
    const a = m.locais.inserir({ nome: "A" });
    const b = m.locais.inserir({ nome: "B", paiId: a });
    const c = m.locais.inserir({ nome: "C", paiId: b });
    const cheio = m.locais.inserir({ nome: "Cheio" });
    const s = m.locais.inserir({ nome: "RECEB", sistema: true });
    m.locais.comSaldo.add(cheio);
    expect(corpo(await erroDe(moverLocal(m.deps, a, c))).error).toBe("PAI_E_DESCENDENTE");
    expect(corpo(await erroDe(moverLocal(m.deps, a, a))).error).toBe("PAI_E_O_PROPRIO");
    expect(corpo(await erroDe(moverLocal(m.deps, c, b))).error).toBe("SEM_MUDANCA");
    expect(corpo(await erroDe(moverLocal(m.deps, c, cheio))).error).toBe("PAI_COM_SALDO");
    expect(corpo(await erroDe(moverLocal(m.deps, s, a))).error).toBe("LOCAL_DE_SISTEMA");
    expect(corpo(await erroDe(moverLocal(m.deps, c, 999))).error).toBe("PAI_INEXISTENTE");
    expect((await erroDe(moverLocal(m.deps, 999, null))).status).toBe(404);
    expect(m.eventos).toEqual([]);

    const r = await moverLocal(m.deps, c, null);
    expect(r).toMatchObject({ paiId: null, caminho: "C" });
    expect(m.eventos[0]).toMatchObject({ acao: "EDICAO", entidade: "localizacao", resumo: "Local pai: de A > B para —" });
  });
});

describe("excluirLocal", () => {
  it("com filhos 409 LOCAL_COM_FILHOS; em uso 409 EM_USO; de sistema 422; livre exclui e registra", async () => {
    const m = montarMundoDeLocais();
    const a = m.locais.inserir({ nome: "A" });
    const b = m.locais.inserir({ nome: "B", paiId: a });
    const s = m.locais.inserir({ nome: "RECEB", sistema: true });
    const filhos = await erroDe(excluirLocal(m.deps, a));
    expect([filhos.status, corpo(filhos)]).toEqual([409, { error: "LOCAL_COM_FILHOS", message: "A localização tem locais dentro dela." }]);
    m.locais.usos.set(b, { itens: 2, movimentacoes: 0 });
    const uso = await erroDe(excluirLocal(m.deps, b));
    expect(uso.status).toBe(409);
    expect(uso.corpo).toMatchObject({ error: "EM_USO", usos: { itens: 2, movimentacoes: 0 } });
    expect(corpo(await erroDe(excluirLocal(m.deps, s))).error).toBe("LOCAL_DE_SISTEMA");
    m.locais.usos.clear();
    await excluirLocal(m.deps, b);
    await excluirLocal(m.deps, a);
    expect(m.eventos.map((e) => e?.acao)).toEqual(["EXCLUSAO", "EXCLUSAO"]);
    expect((await erroDe(excluirLocal(m.deps, a))).status).toBe(404);
  });

  it("filho criado entre a checagem e a exclusão (FK_LAB_EST_LOCALIZACAO_PAI) dá a mesma resposta", async () => {
    const m = montarMundoDeLocais();
    const a = m.locais.inserir({ nome: "A" });
    m.locais.remover = async () => {
      throw new ReferenciaInvalidaError("FK_LAB_EST_LOCALIZACAO_PAI", "FILHO_EXISTENTE");
    };
    expect(corpo(await erroDe(excluirLocal(m.deps, a))).error).toBe("LOCAL_COM_FILHOS");
  });
});

describe("tipos de local", () => {
  it("cria com sigla normalizada; sigla END e inválida 422 SIGLA_INVALIDA; nome e sigla duplicados 409", async () => {
    const m = montarMundoDeLocais();
    const t = await criarTipoDeLocal(m.deps, { nome: "Prateleira", sigla: " prt " });
    expect(t).toEqual({ id: t.id, nome: "Prateleira", sigla: "PRT", ativo: true, usos: 0 });
    expect(corpo(await erroDe(criarTipoDeLocal(m.deps, { nome: "X", sigla: "END" }))).error).toBe("SIGLA_INVALIDA");
    expect((await erroDe(criarTipoDeLocal(m.deps, { nome: "X", sigla: "A1" }))).status).toBe(422);
    expect(corpo(await erroDe(criarTipoDeLocal(m.deps, { nome: " prateleira " }))).error).toBe("LOCAL_TIPO_DUPLICADO");
    expect(corpo(await erroDe(criarTipoDeLocal(m.deps, { nome: "Outro", sigla: "PRT" }))).error).toBe("SIGLA_DUPLICADA");
    expect((await criarTipoDeLocal(m.deps, { nome: "Sem sigla", sigla: "  " })).sigla).toBeNull();
    expect(m.eventos.filter(Boolean).map((e) => [e?.acao, e?.entidade])).toEqual([
      ["CRIACAO", "local_tipo"],
      ["CRIACAO", "local_tipo"],
    ]);
  });

  it("altera; ativo só Admin; lista só ativos sem incluirInativos; 404", async () => {
    const m = montarMundoDeLocais();
    const t = await criarTipoDeLocal(m.deps, { nome: "Caixa", sigla: "CX" });
    expect((await atualizarTipoDeLocal(m.deps, t.id, { nome: "Caixa grande", sigla: null }, "EDITOR"))).toMatchObject({ nome: "Caixa grande", sigla: null });
    expect((await erroDe(atualizarTipoDeLocal(m.deps, t.id, { ativo: false }, "EDITOR"))).status).toBe(403);
    await atualizarTipoDeLocal(m.deps, t.id, { ativo: false }, "ADMIN");
    expect(await listarTiposDeLocal(m.deps, { incluirInativos: false })).toEqual([]);
    expect(await listarTiposDeLocal(m.deps, { incluirInativos: true })).toHaveLength(1);
    expect(corpo(await erroDe(atualizarTipoDeLocal(m.deps, 999, { nome: "x" }, "ADMIN"))).error).toBe("LOCAL_TIPO_NAO_ENCONTRADO");
    expect(m.eventos.filter(Boolean).map((e) => e?.acao)).toEqual(["CRIACAO", "EDICAO", "EDICAO"]);
  });
});

describe("traduzirErroDeLocal: nenhum erro do banco vira 500", () => {
  const casos: [unknown, number, string][] = [
    [new DuplicidadeError("UK_LOC_NOME_PAI"), 409, "LOCALIZACAO_DUPLICADA"],
    [new DuplicidadeError("UK_LOC_NOME_LOWER"), 409, "LOCALIZACAO_DUPLICADA"],
    [new DuplicidadeError("UK_LOC_CODIGO"), 409, "CODIGO_DUPLICADO"],
    [new DuplicidadeError("UK_LTP_NOME_LOWER"), 409, "LOCAL_TIPO_DUPLICADO"],
    [new DuplicidadeError("UK_LTP_SIGLA"), 409, "SIGLA_DUPLICADA"],
    [new ReferenciaInvalidaError("FK_LAB_EST_LOCALIZACAO_PAI", "PAI_INEXISTENTE"), 422, "PAI_INEXISTENTE"],
    [new ReferenciaInvalidaError("FK_LAB_EST_LOCALIZACAO_PAI", "FILHO_EXISTENTE"), 409, "LOCAL_COM_FILHOS"],
    [new ReferenciaInvalidaError("FK_LAB_EST_LOCALIZACAO_TIPO", "PAI_INEXISTENTE"), 404, "LOCAL_TIPO_NAO_ENCONTRADO"],
    [new CodigoImutavelError(), 422, "CODIGO_IMUTAVEL"],
    [new ViolacaoCheckError("CK_LOC_PAI_PROPRIO"), 422, "PAI_E_O_PROPRIO"],
    [new ViolacaoCheckError("CK_LOC_SISTEMA_RAIZ"), 422, "LOCAL_DE_SISTEMA"],
    [new ViolacaoCheckError("CK_LOC_CODIGO"), 422, "CODIGO_INVALIDO"],
    [new ViolacaoCheckError("CK_LTP_SIGLA"), 422, "SIGLA_INVALIDA"],
  ];
  it.each(casos)("%o -> %i %s", (erro, status, codigo) => {
    const http = traduzirErroDeLocal(erro) as ErroHttp;
    expect(http).toBeInstanceOf(ErroHttp);
    expect(http.status).toBe(status);
    expect(corpo(http).error).toBe(codigo);
    expect(corpo(http).message).toMatch(/\S/);
  });

  it("o que não é do domínio de locais volta intacto", () => {
    const outro = new Error("boom");
    expect(traduzirErroDeLocal(outro)).toBe(outro);
  });
});

describe("defeitos do verificador-3", () => {
  it("reativar filho sob pai que ganhou itens é recusado (422 PAI_COM_SALDO) e o filho continua inativo", async () => {
    const m = montarMundoDeLocais();
    const pai = await criarLocal(m.deps, { nome: "Pai" });
    const filho = await criarLocal(m.deps, { nome: "Filho", paiId: pai.id });
    await atualizarLocal(m.deps, filho.id, { ativo: false }, "ADMIN");
    m.locais.comSaldo.add(pai.id);
    const e = await erroDe(atualizarLocal(m.deps, filho.id, { ativo: true }, "ADMIN"));
    expect([e.status, corpo(e).error]).toEqual([422, "PAI_COM_SALDO"]);
    expect(corpo(e).message).toMatch(/itens/);
    expect((await listarLocais(m.deps, {})).find((l) => l.id === filho.id)?.ativo).toBe(false);
  });

  it("dois 'mover' simultâneos (A->B e B->A) são serializados: só um passa e não grava ciclo", async () => {
    const m = montarMundoDeLocais();
    const a = await criarLocal(m.deps, { nome: "A" });
    const b = await criarLocal(m.deps, { nome: "B" });
    const r = await Promise.allSettled([moverLocal(m.deps, a.id, b.id), moverLocal(m.deps, b.id, a.id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const falha = r.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(corpo(falha.reason as ErroHttp).error).toBe("PAI_E_DESCENDENTE");
    const l = await listarLocais(m.deps, {});
    const pa = l.find((x) => x.id === a.id)?.paiId;
    const pb = l.find((x) => x.id === b.id)?.paiId;
    expect(pa === b.id && pb === a.id).toBe(false);
  });

  it("o evento do mover é registrado só depois que a gravação terminou (fora da trava)", async () => {
    const m = montarMundoDeLocais();
    const a = await criarLocal(m.deps, { nome: "A" });
    const b = await criarLocal(m.deps, { nome: "B" });
    let dentroDaTrava = false;
    const original = m.locais.serializado.bind(m.locais);
    m.locais.serializado = async (fn) => {
      dentroDaTrava = true;
      try {
        return await original(fn);
      } finally {
        dentroDaTrava = false;
      }
    };
    const registrar = m.deps.registrar;
    let registradoDentro: boolean | null = null;
    m.deps.registrar = async (e) => {
      registradoDentro = dentroDaTrava;
      await registrar(e);
    };
    await moverLocal(m.deps, a.id, b.id);
    expect(registradoDentro).toBe(false);
  });
});

describe("nome único por pai (etapa 2): renomear e mover", () => {
  it("renomear para um nome já usado por outro ativo do mesmo pai é 409; em outro pai passa", async () => {
    const m = montarMundoDeLocais();
    const p1 = await criarLocal(m.deps, { nome: "P1" });
    const p2 = await criarLocal(m.deps, { nome: "P2" });
    await criarLocal(m.deps, { nome: "Andar 1", paiId: p1.id });
    const a2 = await criarLocal(m.deps, { nome: "Andar 2", paiId: p1.id });
    const fora = await criarLocal(m.deps, { nome: "Andar 9", paiId: p2.id });
    const e = await erroDe(atualizarLocal(m.deps, a2.id, { nome: "andar 1" }, "EDITOR"));
    expect([e.status, corpo(e).error]).toEqual([409, "LOCALIZACAO_DUPLICADA"]);
    expect((await atualizarLocal(m.deps, fora.id, { nome: "Andar 1" }, "EDITOR")).caminho).toBe("P2 > Andar 1");
  });

  it("renomear só a caixa do próprio nome não conflita consigo mesmo", async () => {
    const m = montarMundoDeLocais();
    const a = await criarLocal(m.deps, { nome: "gaveta" });
    expect((await atualizarLocal(m.deps, a.id, { nome: "Gaveta" }, "EDITOR")).nome).toBe("Gaveta");
  });

  it("mover para um pai que já tem um ativo com o mesmo nome é 409 e nada muda; mover para pai sem conflito passa", async () => {
    const m = montarMundoDeLocais();
    const p1 = await criarLocal(m.deps, { nome: "P1" });
    const p2 = await criarLocal(m.deps, { nome: "P2" });
    await criarLocal(m.deps, { nome: "Andar 1", paiId: p1.id });
    const igual = await criarLocal(m.deps, { nome: "Andar 1", paiId: p2.id });
    const e = await erroDe(moverLocal(m.deps, igual.id, p1.id));
    expect([e.status, corpo(e).error]).toEqual([409, "LOCALIZACAO_DUPLICADA"]);
    expect(m.eventos.filter((x) => x?.acao === "EDICAO")).toEqual([]);
    const livre = await criarLocal(m.deps, { nome: "Andar 7", paiId: p2.id });
    expect((await moverLocal(m.deps, livre.id, p1.id)).caminho).toBe("P1 > Andar 7");
  });

  it("renomear e mover pedem a atualização do texto dos itens do local e dos descendentes", async () => {
    const m = montarMundoDeLocais();
    const a = await criarLocal(m.deps, { nome: "A" });
    const b = await criarLocal(m.deps, { nome: "B", paiId: a.id });
    const c = await criarLocal(m.deps, { nome: "C", paiId: b.id });
    await atualizarLocal(m.deps, b.id, { nome: "B2" }, "EDITOR");
    expect(m.locais.textosAtualizados.at(-1)?.sort()).toEqual([b.id, c.id].sort());
    await moverLocal(m.deps, b.id, null);
    expect(m.locais.textosAtualizados.at(-1)?.sort()).toEqual([b.id, c.id].sort());
  });

  it("saldo do pai vem do id (linha de endereço), não do nome", async () => {
    const m = montarMundoDeLocais();
    const x = m.locais.inserir({ nome: "Igual" });
    const y = m.locais.inserir({ nome: "Igual", paiId: x });
    m.locais.comSaldo.add(x);
    const e = await erroDe(criarLocal(m.deps, { nome: "Filho", paiId: x }));
    expect(corpo(e).error).toBe("PAI_COM_SALDO");
    expect((await criarLocal(m.deps, { nome: "Filho", paiId: y })).paiId).toBe(y);
  });
});
