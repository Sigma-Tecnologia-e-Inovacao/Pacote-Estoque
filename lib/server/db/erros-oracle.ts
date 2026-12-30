/**
 * Falhas de persistência que a camada de domínio precisa tratar, sem tipo de ORM nem de driver
 * (porte de `persistence.errors.ts` e `translate-db-error.ts` da develop). Os repositórios traduzem
 * o erro do driver por `traduzirErroOracle`; os casos de uso decidem a resposta HTTP.
 */

/** Uma unidade (ou a unidade de um item) não pode virar "só inteiros" havendo saldo ou movimento fracionado (ADR 0014). */
export class UnidadeComQuantidadeFracionadaError extends Error {
  constructor(readonly unidade: string) {
    super("Há quantidade fracionada nesta unidade");
    this.name = "UnidadeComQuantidadeFracionadaError";
  }
}

export class DuplicidadeError extends Error {
  constructor(readonly constraint: string) {
    super(`Duplicate value violates unique constraint "${constraint}"`);
    this.name = "DuplicidadeError";
  }
}

export class ReferenciaInvalidaError extends Error {
  constructor(
    readonly constraint: string,
    /** ORA-02291 (pai não existe) ou ORA-02292 (há filhos). */
    readonly tipo: "PAI_INEXISTENTE" | "FILHO_EXISTENTE" = "PAI_INEXISTENTE",
  ) {
    super(`Reference violates foreign key constraint "${constraint}"`);
    this.name = "ReferenciaInvalidaError";
  }
}

/**
 * Um CHECK recusou a gravação. Os CHECKs do banco são a última linha de defesa: chegar a um
 * significa que a regra da aplicação foi vencida por uma corrida.
 */
export class ViolacaoCheckError extends Error {
  constructor(readonly constraint: string) {
    super(`Write violates check constraint "${constraint}"`);
    this.name = "ViolacaoCheckError";
  }
}

/** Um valor numérico não cabe na coluna. */
export class ValorForaDoLimiteError extends Error {
  constructor() {
    super("Numeric value out of range for the column");
    this.name = "ValorForaDoLimiteError";
  }
}

/** Texto maior que a coluna (ORA-12899). */
export class TextoLongoDemaisError extends Error {
  constructor(readonly coluna: string) {
    super(`Value too large for column "${coluna}"`);
    this.name = "TextoLongoDemaisError";
  }
}

/**
 * O código do local (LAB_EST_LOCALIZACAO.CODIGO) é imutável: o gatilho TRG_BIU_LOC_CODIGO recusa a
 * troca com `raise_application_error(-20101, ...)`. A aplicação nunca manda trocar; chegar aqui é
 * defesa em profundidade, e a resposta é um 422 claro, não um 500.
 */
export class CodigoImutavelError extends Error {
  constructor() {
    super("O código do local não pode ser alterado");
    this.name = "CodigoImutavelError";
  }
}

/**
 * Uma trava (LOCK TABLE ... WAIT n / NOWAIT) não veio a tempo: outra transação segura o recurso.
 * É passageiro; a resposta é um 409 pedindo para tentar de novo, não um 500.
 */
export class RecursoOcupadoError extends Error {
  constructor() {
    super("Resource busy: lock not acquired in time");
    this.name = "RecursoOcupadoError";
  }
}

const ORA_UNIQUE = 1; // ORA-00001
const ORA_CODIGO_IMUTAVEL = 20101;
/** ORA-00054/ORA-30006 (a trava não veio no tempo) e ORA-00060 (deadlock: o Oracle escolheu esta transação). */
const ORA_RECURSO_OCUPADO = [54, 30006, 60];
const ORA_CHECK = 2290;
const ORA_FK_PAI_INEXISTENTE = 2291;
const ORA_FK_FILHO_EXISTENTE = 2292;
const ORA_FORA_DO_LIMITE = [1438, 1426];
const ORA_TEXTO_LONGO = 12899;

/**
 * O Oracle só dá o nome da constraint dentro da mensagem:
 * `ORA-00001: unique constraint (INOVA.UK_ITM_CODIGO) violated`. O nome sai como o banco o tem
 * (maiúsculas, sem o schema: `UK_ITM_CODIGO`); os casos de uso comparam com esses nomes.
 */
export function constraintDaMensagemOracle(mensagem: string): string {
  const achado = /\(([^)]+)\)/.exec(mensagem ?? "");
  if (!achado) return "";
  const partes = achado[1].split(".");
  return partes[partes.length - 1].replace(/"/g, "").toUpperCase();
}

/** Erro do oracledb: traz `errorNum` e `message` (`ORA-nnnnn: ...`). */
function numeroOra(erro: unknown): { numero: number; mensagem: string } | null {
  if (!erro || typeof erro !== "object") return null;
  const { errorNum, message } = erro as { errorNum?: unknown; message?: unknown };
  if (typeof errorNum !== "number") return null;
  return { numero: errorNum, mensagem: typeof message === "string" ? message : "" };
}

/**
 * Traduz as falhas que a aplicação sabe tratar (unicidade, chave estrangeira, CHECK, estouro
 * numérico e texto longo, pelo número ORA-) em erros sem driver, mais o ORA-20101 do código de local
 * imutável (`CodigoImutavelError`). Qualquer outro erro (os ORA-20001/ORA-20002 dos gatilhos de
 * imutabilidade de movimentação e item incluídos) volta intacto, então
 * `throw traduzirErroOracle(erro)` é sempre seguro.
 */
export function traduzirErroOracle(erro: unknown): unknown {
  const ora = numeroOra(erro);
  if (!ora) return erro;
  const constraint = constraintDaMensagemOracle(ora.mensagem);
  if (ora.numero === ORA_CODIGO_IMUTAVEL) return new CodigoImutavelError();
  if (ORA_RECURSO_OCUPADO.includes(ora.numero)) return new RecursoOcupadoError();
  if (ora.numero === ORA_UNIQUE) return new DuplicidadeError(constraint);
  if (ora.numero === ORA_FK_PAI_INEXISTENTE) return new ReferenciaInvalidaError(constraint, "PAI_INEXISTENTE");
  if (ora.numero === ORA_FK_FILHO_EXISTENTE) return new ReferenciaInvalidaError(constraint, "FILHO_EXISTENTE");
  if (ora.numero === ORA_CHECK) return new ViolacaoCheckError(constraint);
  if (ORA_FORA_DO_LIMITE.includes(ora.numero)) return new ValorForaDoLimiteError();
  if (ora.numero === ORA_TEXTO_LONGO) {
    // ORA-12899: value too large for column "INOVA"."LAB_EST_ITEM"."DESCRICAO" (actual: 5, maximum: 3)
    const coluna = /column\s+(.+?)\s+\(actual/i.exec(ora.mensagem)?.[1]?.replace(/"/g, "") ?? "";
    return new TextoLongoDemaisError(coluna.split(".").slice(-1)[0] ?? "");
  }
  return erro;
}
