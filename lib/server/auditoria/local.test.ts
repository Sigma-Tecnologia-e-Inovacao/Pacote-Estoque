import { describe, expect, it } from "vitest";
import type { VisaoDeLocal } from "@/lib/server/dominio/local-arvore";
import {
  eventoDeCriacaoDeLocal,
  eventoDeCriacaoDeTipoDeLocal,
  eventoDeEdicaoDeLocal,
  eventoDeEdicaoDeTipoDeLocal,
  eventoDeExclusaoDeLocal,
} from "./local";

const visao = (extra: Partial<VisaoDeLocal> = {}): VisaoDeLocal => ({
  id: 5,
  nome: "Gaveta 3",
  codigo: "PRT-0012",
  paiId: 1,
  ativo: true,
  sistema: false,
  localTipoId: 2,
  tipoNome: "Prateleira",
  descricao: null,
  usos: { itens: 0, movimentacoes: 0 },
  caminho: "Armário A > Gaveta 3",
  temFilhosAtivos: false,
  ...extra,
});

describe("eventos de local", () => {
  it("criação: rótulo com código e nome, e os campos do local", () => {
    const e = eventoDeCriacaoDeLocal(visao(), "Armário A");
    expect(e).toMatchObject({
      acao: "CRIACAO",
      entidade: "localizacao",
      entidadeId: 5,
      rotulo: "PRT-0012 — Gaveta 3",
      resumo: "Localização cadastrada.",
      detalhes: { campos: { codigo: "PRT-0012", nome: "Gaveta 3", pai: "Armário A", tipo: "Prateleira", descricao: null } },
    });
  });

  it("renomear: só o nome no resumo", () => {
    const e = eventoDeEdicaoDeLocal({ local: visao(), pai: "Armário A" }, { local: visao({ nome: "Gaveta 4" }), pai: "Armário A" });
    expect(e).toMatchObject({ acao: "EDICAO", entidade: "localizacao", resumo: "Nome: de Gaveta 3 para Gaveta 4", rotulo: "PRT-0012 — Gaveta 4" });
  });

  it("mover: pai anterior e novo (pelo caminho), e virar raiz", () => {
    const e = eventoDeEdicaoDeLocal({ local: visao(), pai: "Armário A" }, { local: visao({ paiId: 9 }), pai: "Sala > Armário B" });
    expect(e?.resumo).toBe("Local pai: de Armário A para Sala > Armário B");
    expect(eventoDeEdicaoDeLocal({ local: visao(), pai: "Armário A" }, { local: visao({ paiId: null }), pai: null })?.resumo).toBe(
      "Local pai: de Armário A para —",
    );
  });

  it("inativar, trocar tipo e descrição; nada mudou = null", () => {
    const antes = { local: visao(), pai: "Armário A" };
    expect(eventoDeEdicaoDeLocal(antes, { local: visao({ ativo: false }), pai: "Armário A" })?.resumo).toBe("Ativo: de sim para não");
    expect(eventoDeEdicaoDeLocal(antes, { local: visao({ tipoNome: null, descricao: "x" }), pai: "Armário A" })?.resumo).toBe(
      "Descrição: de — para x; Tipo: de Prateleira para —",
    );
    expect(eventoDeEdicaoDeLocal(antes, antes)).toBeNull();
  });

  it("exclusão guarda o rótulo", () => {
    expect(eventoDeExclusaoDeLocal(visao())).toMatchObject({ acao: "EXCLUSAO", entidade: "localizacao", rotulo: "PRT-0012 — Gaveta 3", resumo: "Localização excluída." });
  });
});

describe("eventos de tipo de local", () => {
  const tipo = { id: 2, nome: "Prateleira", sigla: "PRT", ativo: true, usos: 0 };

  it("criação e alteração (nome, sigla, ativo)", () => {
    expect(eventoDeCriacaoDeTipoDeLocal(tipo)).toMatchObject({
      acao: "CRIACAO",
      entidade: "local_tipo",
      entidadeId: 2,
      rotulo: "Prateleira",
      resumo: "Tipo de local cadastrado.",
      detalhes: { campos: { nome: "Prateleira", sigla: "PRT", ativo: true } },
    });
    expect(eventoDeEdicaoDeTipoDeLocal(tipo, { ...tipo, sigla: null, ativo: false })?.resumo).toBe("Sigla: de PRT para —; Ativo: de sim para não");
    expect(eventoDeEdicaoDeTipoDeLocal(tipo, tipo)).toBeNull();
  });
});
