import { describe, expect, it } from "vitest";
import { CADASTROS } from "./cadastro";

/** O cadastro de "fabricantes" passou a se chamar "fornecedores" para quem usa; os nomes internos não mudam. */
describe("cadastro de fornecedores (antes fabricantes)", () => {
  const c = CADASTROS.fabricante;

  it("as frases e mensagens falam em fornecedor", () => {
    expect(c.rotulo).toBe("Fornecedor");
    expect(c.rotuloComArtigo).toBe("O fornecedor");
    expect(c.naoEncontrada(7)).toBe('Fornecedor "7" não encontrado.');
    expect(c.duplicada.message).toBe("Já existe um fornecedor com este nome.");
  });

  it("tabela, coluna, tipo e código de erro continuam os mesmos (contrato e banco não mudam)", () => {
    expect(c.tipo).toBe("fabricante");
    expect(c.tabela).toBe("LAB_EST_FABRICANTE");
    expect(c.colunaDoItem).toBe("FABRICANTE");
    expect(c.duplicada.error).toBe("FABRICANTE_DUPLICADO");
  });
});
