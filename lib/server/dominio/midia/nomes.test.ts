import { describe, expect, it } from "vitest";
import { nomeParaExibir, tituloPadrao } from "./nomes";

describe("nomes de arquivo para exibir", () => {
  it("tira caminho e caracteres de controle, mantém acento", () => {
    expect(nomeParaExibir("C:\\Users\\x\\Demonstração.mp4", "video")).toBe("Demonstração.mp4");
    expect(nomeParaExibir("../../etc/passwd", "video")).toBe("passwd");
    expect(nomeParaExibir('a"b\u0000c.mp4', "video")).toBe("abc.mp4");
    expect(nomeParaExibir("", "video")).toBe("video");
    expect(nomeParaExibir("x".repeat(400), "video")).toHaveLength(255);
  });

  it("o título padrão é o nome sem a extensão, cortado no limite", () => {
    expect(tituloPadrao("Setup do robô.mp4", 160)).toBe("Setup do robô");
    expect(tituloPadrao("a.b.webm", 160)).toBe("a.b");
    expect(tituloPadrao(".mp4", 160)).toBe("Sem título");
    expect(tituloPadrao("x".repeat(300) + ".mp4", 160)).toHaveLength(160);
  });
});
