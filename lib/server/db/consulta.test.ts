import oracledb from "oracledb";
import { describe, expect, it } from "vitest";
import { emLista, linhasEmMinusculas, prepararBinds } from "./consulta";

describe("prepararBinds", () => {
  it("vira booleano em 1/0 e undefined em NULL, mantendo números e null", () => {
    expect(prepararBinds({ a: true, b: false, c: undefined, d: 7, e: null })).toEqual({
      a: 1,
      b: 0,
      c: null,
      d: 7,
      e: null,
    });
  });

  it("ajusta toda string para ISO-8859-1 (charset do banco)", () => {
    expect(prepararBinds({ nome: "Ana — “Ç”", n: 1 })).toEqual({ nome: 'Ana - "Ç"', n: 1 });
  });

  it("manda a data como TIMESTAMP WITH TIME ZONE (instante exato, sem depender do fuso do processo)", () => {
    const data = new Date("2026-11-13T12:00:00.000Z");
    const bind = prepararBinds({ data }).data as { val: Date; type: unknown };
    expect(bind.val).toBe(data);
    expect(bind.type).toBe(oracledb.DB_TYPE_TIMESTAMP_TZ);
  });
});

describe("emLista", () => {
  it("monta marcadores nomeados e seus binds", () => {
    expect(emLista("id", [10, 20])).toEqual({ sql: ":id0, :id1", binds: { id0: 10, id1: 20 } });
  });

  it("responde NULL (não casa com nada) para lista vazia", () => {
    expect(emLista("id", [])).toEqual({ sql: "NULL", binds: {} });
  });

  it("recusa mais de 1000 elementos (limite do Oracle)", () => {
    expect(() => emLista("id", Array.from({ length: 1001 }, (_, i) => i))).toThrow(RangeError);
  });
});

describe("linhasEmMinusculas", () => {
  it("põe as chaves em minúsculas", () => {
    expect(linhasEmMinusculas([{ ITEM_ID: 5, NOME: "x" }])).toEqual([{ item_id: 5, nome: "x" }]);
  });

  it("aceita resultado ausente", () => {
    expect(linhasEmMinusculas(undefined)).toEqual([]);
  });
});
