import { describe, expect, it } from "vitest";
import {
  CodigoImutavelError,
  DuplicidadeError,
  RecursoOcupadoError,
  ReferenciaInvalidaError,
  TextoLongoDemaisError,
  ValorForaDoLimiteError,
  ViolacaoCheckError,
  traduzirErroOracle,
} from "./erros-oracle";

const oraError = (errorNum: number, message: string) => Object.assign(new Error(message), { errorNum });

describe("traduzirErroOracle", () => {
  it("traduz ORA-00001 e lê o nome da constraint", () => {
    const erro = traduzirErroOracle(oraError(1, "ORA-00001: unique constraint (INOVA.UK_ITM_CODIGO) violated"));
    expect(erro).toBeInstanceOf(DuplicidadeError);
    expect((erro as DuplicidadeError).constraint).toBe("UK_ITM_CODIGO");
  });

  it("lê nome entre aspas", () => {
    const erro = traduzirErroOracle(oraError(1, 'ORA-00001: unique constraint (INOVA."UK_ITM_NP") violated'));
    expect((erro as DuplicidadeError).constraint).toBe("UK_ITM_NP");
  });

  it("mantém o nome sem schema e em maiúsculas", () => {
    const erro = traduzirErroOracle(oraError(1, "ORA-00001: unique constraint (uk_mov_chave_idempotencia) violated"));
    expect((erro as DuplicidadeError).constraint).toBe("UK_MOV_CHAVE_IDEMPOTENCIA");
  });

  it("traduz ORA-02291 e ORA-02292 como violação de chave estrangeira, dizendo qual", () => {
    const pai = traduzirErroOracle(
      oraError(2291, "ORA-02291: integrity constraint (INOVA.FK_LAB_EST_ITEM_CAT) violated - parent key not found"),
    ) as ReferenciaInvalidaError;
    const filho = traduzirErroOracle(
      oraError(2292, "ORA-02292: integrity constraint (INOVA.FK_LAB_EST_ITEM_CAT) violated - child record found"),
    ) as ReferenciaInvalidaError;
    expect(pai).toBeInstanceOf(ReferenciaInvalidaError);
    expect(pai.constraint).toBe("FK_LAB_EST_ITEM_CAT");
    expect(pai.tipo).toBe("PAI_INEXISTENTE");
    expect(filho.tipo).toBe("FILHO_EXISTENTE");
  });

  it("traduz ORA-02290 como violação de CHECK", () => {
    const erro = traduzirErroOracle(oraError(2290, "ORA-02290: check constraint (INOVA.CK_ITM_NP_UNIDADE) violated"));
    expect(erro).toBeInstanceOf(ViolacaoCheckError);
    expect((erro as ViolacaoCheckError).constraint).toBe("CK_ITM_NP_UNIDADE");
  });

  it("traduz ORA-01438 e ORA-01426 como estouro numérico", () => {
    expect(traduzirErroOracle(oraError(1438, "ORA-01438: value larger"))).toBeInstanceOf(ValorForaDoLimiteError);
    expect(traduzirErroOracle(oraError(1426, "ORA-01426: overflow"))).toBeInstanceOf(ValorForaDoLimiteError);
  });

  it("traduz ORA-12899 e diz a coluna", () => {
    const erro = traduzirErroOracle(
      oraError(12899, 'ORA-12899: value too large for column "INOVA"."LAB_EST_ITEM"."DESCRICAO" (actual: 400, maximum: 300)'),
    );
    expect(erro).toBeInstanceOf(TextoLongoDemaisError);
    expect((erro as TextoLongoDemaisError).coluna).toBe("DESCRICAO");
  });

  it("deixa intactos os outros ORA- (gatilhos de imutabilidade) e os erros comuns", () => {
    const gatilho = oraError(20001, "ORA-20001: movimentacao e imutavel");
    const comum = new Error("boom");
    expect(traduzirErroOracle(gatilho)).toBe(gatilho);
    expect(traduzirErroOracle(comum)).toBe(comum);
    expect(traduzirErroOracle("texto")).toBe("texto");
    const outro = oraError(20002, "ORA-20002: item nao pode ser excluido");
    expect(traduzirErroOracle(outro)).toBe(outro);
  });

  it("traduz o ORA-20101 do gatilho TRG_BIU_LOC_CODIGO (código do local imutável)", () => {
    const erro = traduzirErroOracle(
      oraError(20101, "ORA-20101: O codigo do endereco nao pode ser alterado.\nORA-06512: at \"INOVA.TRG_BIU_LOC_CODIGO\", line 5"),
    );
    expect(erro).toBeInstanceOf(CodigoImutavelError);
  });

  it("traduz ORA-30006 e ORA-00054 (recurso ocupado, a trava não veio no tempo) em RecursoOcupadoError", () => {
    expect(traduzirErroOracle(oraError(30006, "ORA-30006: resource busy; acquire with WAIT timeout expired"))).toBeInstanceOf(RecursoOcupadoError);
    expect(traduzirErroOracle(oraError(54, "ORA-00054: resource busy and acquire with NOWAIT specified"))).toBeInstanceOf(RecursoOcupadoError);
    // S-10: o deadlock (a transação já é desfeita) também é passageiro: 409 "tente de novo", nunca 500.
    expect(traduzirErroOracle(oraError(60, "ORA-00060: deadlock detected while waiting for resource"))).toBeInstanceOf(RecursoOcupadoError);
  });
});
