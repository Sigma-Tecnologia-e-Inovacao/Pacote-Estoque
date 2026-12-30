import { describe, expect, it } from "vitest";
import { detectarFormato, disposicaoDoArquivo, tipoPorExtensao } from "./arquivo-de-item";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBPVP8 ")]);

describe("detectarFormato (pelos primeiros bytes)", () => {
  it("reconhece JPG, PNG, WebP e PDF", () => {
    expect(detectarFormato(JPG)).toEqual({ extensao: "jpg", tipo: "image/jpeg" });
    expect(detectarFormato(PNG)).toEqual({ extensao: "png", tipo: "image/png" });
    expect(detectarFormato(WEBP)).toEqual({ extensao: "webp", tipo: "image/webp" });
    expect(detectarFormato(Buffer.from("%PDF-1.7\n..."))).toEqual({ extensao: "pdf", tipo: "application/pdf" });
  });

  it("aceita PDF com alguns bytes antes do %PDF- (dentro do primeiro KB)", () => {
    expect(detectarFormato(Buffer.concat([Buffer.from("\n\n lixo "), Buffer.from("%PDF-1.4")]))?.extensao).toBe("pdf");
    expect(detectarFormato(Buffer.concat([Buffer.alloc(2000), Buffer.from("%PDF-1.4")]))).toBeNull();
  });

  it("recusa o que não é um desses (executável, HTML, SVG, texto, vazio, RIFF que não é WebP)", () => {
    for (const lixo of [Buffer.from("MZ\x90\x00"), Buffer.from("<html><script>"), Buffer.from("<svg xmlns="), Buffer.from("texto qualquer"), Buffer.alloc(0), Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE")])]) {
      expect(detectarFormato(lixo)).toBeNull();
    }
  });
});

describe("tipo e disposição", () => {
  it("o tipo servido vem da extensão que o servidor escolheu", () => {
    expect(tipoPorExtensao("a.jpg")).toBe("image/jpeg");
    expect(tipoPorExtensao("a.png")).toBe("image/png");
    expect(tipoPorExtensao("a.webp")).toBe("image/webp");
    expect(tipoPorExtensao("a.pdf")).toBe("application/pdf");
  });

  it("Content-Disposition com nome acentuado em ASCII e em UTF-8 (RFC 5987)", () => {
    expect(disposicaoDoArquivo("attachment", "Manual do robô.pdf")).toBe("attachment; filename=\"Manual do rob_.pdf\"; filename*=UTF-8''Manual%20do%20rob%C3%B4.pdf");
    expect(disposicaoDoArquivo("inline", 'a"b\\c.pdf')).toContain('filename="a_b_c.pdf"');
  });
});
