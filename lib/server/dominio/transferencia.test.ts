import { describe, expect, it } from "vitest";
import { efeitoNoEstoque } from "./movimentacao";
import { chaveDaLinha } from "./transferencia";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("chaveDaLinha (idempotência por linha da transferência)", () => {
  const chave = "3f0c2a52-8b1e-4d6a-9a53-1c2d3e4f5a6b";

  it("tem o formato de UUID e cabe nos 36 caracteres da coluna", () => {
    expect(chaveDaLinha(chave, 7)).toMatch(UUID);
    expect(chaveDaLinha(chave, 7)).toHaveLength(36);
  });

  it("é a mesma para o mesmo pedido e item (e não diferencia caixa da chave)", () => {
    expect(chaveDaLinha(chave, 7)).toBe(chaveDaLinha(chave, 7));
    expect(chaveDaLinha(chave.toUpperCase(), 7)).toBe(chaveDaLinha(chave, 7));
  });

  it("muda com o item e com a chave do pedido", () => {
    expect(chaveDaLinha(chave, 7)).not.toBe(chaveDaLinha(chave, 8));
    expect(chaveDaLinha(chave, 7)).not.toBe(chaveDaLinha("3f0c2a52-8b1e-4d6a-9a53-1c2d3e4f5a6c", 7));
  });
});

describe("efeitoNoEstoque da transferência", () => {
  it("não muda o estoque do item (só o dos endereços), com ou sem projeto", () => {
    expect(efeitoNoEstoque({ tipo: "TRANSFERENCIA", motivo: "TRANSFERENCIA" })).toBe(0);
    expect(efeitoNoEstoque({ tipo: "TRANSFERENCIA", motivo: "TRANSFERENCIA", deProjeto: true })).toBe(0);
  });
});
