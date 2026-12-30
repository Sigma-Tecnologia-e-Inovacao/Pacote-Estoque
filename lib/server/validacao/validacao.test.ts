import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import {
  esquemaDeAlteracaoDeUsuario,
  esquemaDeAlterarSenha,
  esquemaDeListaDeUsuarios,
  esquemaDeLogin,
  esquemaDeNovoUsuario,
} from "./auth";
import { esquemaDeListaDeItens } from "./itens";
import {
  esquemaDeAlteracaoDeLocal,
  esquemaDeAlteracaoDeTipoDeLocal,
  esquemaDeIncluirInativos,
  esquemaDeListaDeLocais,
  esquemaDeMoverLocal,
  esquemaDeNovoLocal,
  esquemaDeNovoTipoDeLocal,
} from "./locais";
import { queryComoObjeto, validar, validarId } from "./validar";

function mensagens(esquema: Parameters<typeof validar>[0], dados: unknown): string[] {
  try {
    validar(esquema, dados);
  } catch (erro) {
    expect((erro as ErroHttp).status).toBe(400);
    return (erro as ErroHttp).corpo && typeof (erro as ErroHttp).corpo === "object"
      ? (((erro as ErroHttp).corpo as { message: string[] }).message)
      : [];
  }
  return [];
}

describe("validação do corpo", () => {
  it("login exige e-mail e senha e limita o tamanho; a mensagem nunca repete o valor", () => {
    expect(mensagens(esquemaDeLogin, {})).toHaveLength(2);
    const msg = mensagens(esquemaDeLogin, { email: "a@b.com", senha: "x".repeat(129) });
    expect(msg).toEqual(["senha: senha deve ter no máximo 128 caracteres."]);
    expect(msg.join("")).not.toContain("xxxx");
  });

  it("troca de senha: exige os três campos e recusa senha acima de 128", () => {
    expect(mensagens(esquemaDeAlterarSenha, { senhaAtual: "a" })).toHaveLength(2);
    expect(mensagens(esquemaDeAlterarSenha, { senhaAtual: "a", novaSenha: "b".repeat(129), confirmacao: "b" })).toHaveLength(1);
  });

  it("novo usuário: e-mail e perfil válidos, senha de 8 a 128, nome sem espaços nas pontas", () => {
    const ok = validar(esquemaDeNovoUsuario, { nome: "  Ana  ", email: " ana@x.com ", perfil: "EDITOR", senha: "12345678", profissao: " Eng " });
    expect(ok).toMatchObject({ nome: "Ana", email: "ana@x.com", profissao: "Eng" });
    expect(mensagens(esquemaDeNovoUsuario, { nome: "A", email: "nao-e-email", perfil: "ROOT", senha: "curta" })).toHaveLength(3);
  });

  it("alteração: tudo opcional, profissão aceita null, ativo precisa ser booleano", () => {
    expect(validar(esquemaDeAlteracaoDeUsuario, {})).toEqual({});
    expect(validar(esquemaDeAlteracaoDeUsuario, { profissao: null })).toEqual({ profissao: null });
    expect(mensagens(esquemaDeAlteracaoDeUsuario, { ativo: "sim" })).toHaveLength(1);
    expect(mensagens(esquemaDeAlteracaoDeUsuario, { nome: "   " })).toHaveLength(1);
  });

  it("listagem: ativo true/false vira booleano; outro valor é 400", () => {
    expect(validar(esquemaDeListaDeUsuarios, { ativo: "false", busca: "x" })).toEqual({ ativo: false, busca: "x" });
    expect(mensagens(esquemaDeListaDeUsuarios, { ativo: "talvez" })).toHaveLength(1);
  });
});

describe("auxiliares", () => {
  it("queryComoObjeto lê o primeiro valor de cada parâmetro", () => {
    expect(queryComoObjeto("http://x/y?a=1&a=2&b=z")).toEqual({ a: "1", b: "z" });
  });
  it("validarId aceita inteiro positivo e recusa o resto com 400", () => {
    expect(validarId("12")).toBe(12);
    for (const ruim of ["0", "-1", "1.5", "abc", "", "99999999999999999999"]) {
      expect(() => validarId(ruim)).toThrow(ErroHttp);
    }
  });
});

describe("validação dos locais e tipos de local", () => {
  it("novo local: só nome vale (app antigo); pai, tipo, código e descrição opcionais; desconhecido é 400", () => {
    expect(validar(esquemaDeNovoLocal, { nome: "  Gaveta  " })).toEqual({ nome: "Gaveta" });
    expect(validar(esquemaDeNovoLocal, { nome: "G", paiId: 3, tipoId: null, codigo: "prt-1", descricao: null })).toMatchObject({ paiId: 3, tipoId: null });
    expect(mensagens(esquemaDeNovoLocal, { nome: "  " })).toHaveLength(1);
    expect(mensagens(esquemaDeNovoLocal, { nome: "x".repeat(121) })).toHaveLength(1);
    expect(mensagens(esquemaDeNovoLocal, { nome: "G", paiId: 0 })).toHaveLength(1);
    expect(mensagens(esquemaDeNovoLocal, { nome: "G", paiId: "1" })).toHaveLength(1);
    expect(mensagens(esquemaDeNovoLocal, { nome: "G", descricao: "d".repeat(301) })).toHaveLength(1);
    expect(mensagens(esquemaDeNovoLocal, { nome: "G", sistema: true })).toEqual(["sistema: propriedade não permitida."]);
  });

  it("alteração: o código não entra; ativo booleano; tipo e descrição aceitam null", () => {
    expect(validar(esquemaDeAlteracaoDeLocal, { tipoId: null, descricao: null, ativo: false })).toEqual({ tipoId: null, descricao: null, ativo: false });
    expect(mensagens(esquemaDeAlteracaoDeLocal, { codigo: "X-1" })).toEqual(["codigo: propriedade não permitida."]);
    expect(mensagens(esquemaDeAlteracaoDeLocal, { ativo: "sim" })).toHaveLength(1);
  });

  it("mover exige paiId (inteiro positivo ou null)", () => {
    expect(validar(esquemaDeMoverLocal, { paiId: null })).toEqual({ paiId: null });
    expect(validar(esquemaDeMoverLocal, { paiId: 4 })).toEqual({ paiId: 4 });
    expect(mensagens(esquemaDeMoverLocal, {})).toHaveLength(1);
    expect(mensagens(esquemaDeMoverLocal, { paiId: -1 })).toHaveLength(1);
  });

  it("árvore e tipos: incluirInativos true/false; listagem plana mantém ativo e busca", () => {
    expect(validar(esquemaDeIncluirInativos, {})).toEqual({ incluirInativos: false });
    expect(validar(esquemaDeIncluirInativos, { incluirInativos: "true" })).toEqual({ incluirInativos: true });
    expect(mensagens(esquemaDeIncluirInativos, { incluirInativos: "talvez" })).toHaveLength(1);
    expect(validar(esquemaDeListaDeLocais, { ativo: "true", busca: "gav" })).toEqual({ ativo: true, busca: "gav" });
    expect(mensagens(esquemaDeListaDeLocais, { semsentido: "1" })).toHaveLength(1);
  });

  it("tipo: nome até 60, sigla opcional (null limpa na alteração)", () => {
    expect(validar(esquemaDeNovoTipoDeLocal, { nome: " Prateleira ", sigla: "prt" })).toEqual({ nome: "Prateleira", sigla: "prt" });
    expect(mensagens(esquemaDeNovoTipoDeLocal, { nome: "x".repeat(61) })).toHaveLength(1);
    expect(validar(esquemaDeAlteracaoDeTipoDeLocal, { sigla: null, ativo: true })).toEqual({ sigla: null, ativo: true });
    expect(mensagens(esquemaDeAlteracaoDeTipoDeLocal, { usos: 1 })).toHaveLength(1);
  });
});

describe("lista de itens: filtro por fornecedor (CNPJ do emitente da NF-e)", () => {
  it("aceita 14 dígitos e recusa o que não é CNPJ só com números", () => {
    expect(validar(esquemaDeListaDeItens, { fornecedorCnpj: "12345678000195" })).toMatchObject({ fornecedorCnpj: "12345678000195" });
    expect(validar(esquemaDeListaDeItens, {})).not.toHaveProperty("fornecedorCnpj");
    for (const ruim of ["12.345.678/0001-95", "1234567800019", "123456780001955", "abcdefghijklmn", ""]) {
      expect(mensagens(esquemaDeListaDeItens, { fornecedorCnpj: ruim }), ruim).toHaveLength(1);
    }
  });
});
