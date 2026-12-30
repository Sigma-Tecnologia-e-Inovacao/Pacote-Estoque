import { describe, expect, it } from "vitest";
import { problemasDeContrato } from "./cliente-gerado";

/** Controle do verificador de contrato: sem isto, "nenhum problema" nos testes de integração não provaria nada. */
const registro = (metodo: string, caminho: string, corpo: unknown, status = 200) => [{ metodo, caminho, status, corpo }];

const projeto = { id: 1, codigo: "P1", nome: "Projeto", responsavel: null, ativo: true, usos: { itens: 0, movimentacoes: 0 } };

describe("verificador de contrato do cliente gerado", () => {
  it("aceita uma resposta que segue o modelo (null onde o modelo permite)", () => {
    const { problemas, conferidas } = problemasDeContrato(registro("GET", "/v1/projetos", [projeto]));
    expect(problemas).toEqual([]);
    expect(conferidas).toEqual(["GET /v1/projetos -> ProjetoResponseDto[]"]);
  });

  it("pega campo obrigatório ausente (nome diferente do que a tela lê)", () => {
    const { nome: _nome, ...semNome } = projeto;
    void _nome;
    const { problemas } = problemasDeContrato(registro("GET", "/v1/projetos", [{ ...semNome, descricao: "x" }]));
    expect(problemas).toEqual(["GET /v1/projetos[0].nome: campo obrigatório de ProjetoResponseDto ausente"]);
  });

  it("pega null onde o modelo não aceita, tipo errado e objeto aninhado incompleto", () => {
    const { problemas } = problemasDeContrato(registro("POST", "/v1/projetos", { ...projeto, nome: null, ativo: "sim", usos: { itens: 0 } }));
    expect(problemas.join("\n")).toContain("nome: veio null");
    expect(problemas.join("\n")).toContain("ativo: esperava booleano");
    expect(problemas.join("\n")).toContain("usos.movimentacoes: campo obrigatório");
  });

  it("escolhe a operação mais específica (/itens/saldos não é /itens/{id}) e acusa rota que o cliente não conhece", () => {
    const saldos = problemasDeContrato(registro("GET", "/v1/itens/saldos", []));
    expect(saldos.conferidas[0]).toContain("/v1/itens/saldos");
    expect(problemasDeContrato(registro("GET", "/v1/nao-existe", {})).problemas).toEqual(["GET /v1/nao-existe: o cliente gerado não tem essa operação"]);
  });

  it("ignora respostas de erro", () => {
    expect(problemasDeContrato(registro("GET", "/v1/projetos", { error: "X" }, 422)).problemas).toEqual([]);
  });
});
