import { describe, expect, it } from "vitest";
import { ErroHttp } from "@/lib/server/erros/http";
import { exigirPerfilParaMotivo, motivoSoDoAdmin } from "./motivo-restrito";

describe("motivo AJUSTE: só o Admin lança", () => {
  it("AJUSTE é restrito ao Admin; os demais motivos não", () => {
    expect(motivoSoDoAdmin("AJUSTE")).toBe(true);
    for (const motivo of ["COMPRA", "DEVOLUCAO", "CONSUMO", "EMPRESTIMO", "ENVIO_FILIAL", "DESCARTE", "ALOCACAO", "DEVOLUCAO_AO_ESTOQUE"]) {
      expect(motivoSoDoAdmin(motivo)).toBe(false);
    }
  });

  it("Editor e Visualizador recebem 403 ao lançar AJUSTE", () => {
    for (const perfil of ["EDITOR", "VISUALIZADOR"] as const) {
      let erro: unknown;
      try {
        exigirPerfilParaMotivo("AJUSTE", perfil);
      } catch (e) {
        erro = e;
      }
      expect(erro).toBeInstanceOf(ErroHttp);
      expect((erro as ErroHttp).status).toBe(403);
    }
  });

  it("Admin lança AJUSTE sem erro", () => {
    expect(() => exigirPerfilParaMotivo("AJUSTE", "ADMIN")).not.toThrow();
  });

  it("Editor segue lançando os motivos comuns", () => {
    expect(() => exigirPerfilParaMotivo("COMPRA", "EDITOR")).not.toThrow();
    expect(() => exigirPerfilParaMotivo("CONSUMO", "EDITOR")).not.toThrow();
  });
});
