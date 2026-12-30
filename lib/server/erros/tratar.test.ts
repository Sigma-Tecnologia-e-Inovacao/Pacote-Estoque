import { afterEach, describe, expect, it, vi } from "vitest";
import { SaldoPorEnderecoDivergenteError } from "@/lib/server/dominio/endereco";
import { CodigoImutavelError, DuplicidadeError, RecursoOcupadoError, ReferenciaInvalidaError, ValorForaDoLimiteError } from "@/lib/server/db/erros-oracle";
import { conflito, muitasRequisicoes, naoEncontrado } from "./http";
import { tratar } from "./tratar";

const req = new Request("http://app.local/v1/teste?x=1");

async function executar(erro: unknown) {
  const resposta = await tratar(() => {
    throw erro;
  })(req, undefined);
  return { status: resposta.status, corpo: (await resposta.json()) as Record<string, unknown>, resposta };
}

afterEach(() => vi.restoreAllMocks());

describe("tratar", () => {
  it("devolve a resposta do handler quando não há erro", async () => {
    const resposta = await tratar(() => Response.json({ ok: true }))(req, undefined);
    expect(resposta.status).toBe(200);
  });

  it("espalha o corpo estruturado no nível de cima", async () => {
    const { status, corpo } = await executar(
      conflito({ error: "SALDO_INSUFICIENTE", message: "Saldo insuficiente.", saldoAtualQuantidade: 3 }),
    );
    expect(status).toBe(409);
    expect(corpo).toMatchObject({
      statusCode: 409,
      path: "/v1/teste?x=1",
      error: "SALDO_INSUFICIENTE",
      message: "Saldo insuficiente.",
      saldoAtualQuantidade: 3,
    });
    expect(typeof corpo.timestamp).toBe("string");
  });

  it("mantém o formato padrão de um erro só com texto", async () => {
    const { status, corpo } = await executar(naoEncontrado("Item não encontrado."));
    expect(status).toBe(404);
    expect(corpo).toMatchObject({ statusCode: 404, message: "Item não encontrado.", error: "Not Found" });
  });

  it("manda Retry-After no 429", async () => {
    const { status, resposta } = await executar(muitasRequisicoes({ message: "Muitas tentativas." }, 12.2));
    expect(status).toBe(429);
    expect(resposta.headers.get("Retry-After")).toBe("13");
  });

  it("traduz falha de persistência não tratada em resposta genérica em português", async () => {
    expect((await executar(new DuplicidadeError("UK_X"))).status).toBe(409);
    expect((await executar(new ReferenciaInvalidaError("FK_X", "PAI_INEXISTENTE"))).status).toBe(422);
    expect((await executar(new ReferenciaInvalidaError("FK_X", "FILHO_EXISTENTE"))).status).toBe(409);
    const { status, corpo } = await executar(new ValorForaDoLimiteError());
    expect(status).toBe(422);
    expect(corpo.error).toBe("VALOR_FORA_DO_LIMITE");
    const imutavel = await executar(new CodigoImutavelError());
    expect(imutavel.status).toBe(422);
    expect(imutavel.corpo.error).toBe("CODIGO_IMUTAVEL");
    const ocupado = await executar(new RecursoOcupadoError());
    expect(ocupado.status).toBe(409);
    expect(ocupado.corpo.error).toBe("RECURSO_OCUPADO");
    expect(ocupado.corpo.message).toBe("O estoque está sendo alterado por outra pessoa; tente de novo.");
  });

  it("traduz a divergência do saldo por endereço em 409 com mensagem clara, sem mostrar os números internos", async () => {
    const r = await executar(new SaldoPorEnderecoDivergenteError({ quantidadeNoEndereco: 1, volumeNoEndereco: 0 }));
    expect(r.status).toBe(409);
    expect(r.corpo.error).toBe("SALDO_POR_ENDERECO_DIVERGENTE");
    expect(r.corpo.message).toBe("O saldo por endereço deste item não confere com a quantidade. Avise o administrador antes de lançar.");
  });

  it("esconde o detalhe de um erro inesperado atrás de um 500 e registra a causa no log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { status, corpo } = await executar(new Error("boom: detalhe secreto"));
    expect(status).toBe(500);
    expect(corpo.message).toBe("Internal server error");
    expect(JSON.stringify(corpo)).not.toContain("secreto");
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toContain("boom: detalhe secreto");
  });

  it("não registra no log um erro esperado (4xx)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await executar(conflito({ error: "X" }));
    await executar(naoEncontrado("x"));
    expect(log).not.toHaveBeenCalled();
  });
});
