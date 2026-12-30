import type { TipoArquivo } from "@/lib/server/auditoria/item";

/**
 * Imagem e manual (PDF) do item. O tipo é decidido pelos PRIMEIROS BYTES do arquivo, não pelo nome nem pelo
 * Content-Type que o cliente declara, que qualquer um forja (porte da referência da mesclagem).
 */

export interface FormatoDeArquivo {
  extensao: "jpg" | "png" | "webp" | "pdf";
  tipo: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
}

const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Quantos bytes do início bastam para reconhecer qualquer um dos formatos (o PDF pode ter lixo antes do `%PDF-`). */
export const BYTES_PARA_DETECTAR_FORMATO = 1024;

export function detectarFormato(inicio: Buffer): FormatoDeArquivo | null {
  if (inicio.subarray(0, 3).equals(JPEG)) return { extensao: "jpg", tipo: "image/jpeg" };
  if (inicio.subarray(0, 8).equals(PNG)) return { extensao: "png", tipo: "image/png" };
  if (inicio.subarray(0, 4).toString("latin1") === "RIFF" && inicio.subarray(8, 12).toString("latin1") === "WEBP") {
    return { extensao: "webp", tipo: "image/webp" };
  }
  if (inicio.subarray(0, 1024).toString("latin1").includes("%PDF-")) return { extensao: "pdf", tipo: "application/pdf" };
  return null;
}

/** Os formatos que cada arquivo do item aceita. */
export const TIPOS_POR_ARQUIVO: Record<TipoArquivo, readonly FormatoDeArquivo["tipo"][]> = {
  imagem: ["image/jpeg", "image/png", "image/webp"],
  manual: ["application/pdf"],
};

export const MENSAGEM_DE_TIPO_DO_ARQUIVO: Record<TipoArquivo, string> = {
  imagem: "Formato não aceito. Envie uma imagem JPG, PNG ou WebP.",
  manual: "Formato não aceito. Envie um arquivo PDF.",
};

/** Content-Type de um arquivo já guardado, pela extensão que o servidor mesmo escolheu. */
export function tipoPorExtensao(nome: string): FormatoDeArquivo["tipo"] {
  switch (nome.split(".").pop()) {
    case "jpg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    default:
      return "application/pdf";
  }
}

/** Content-Disposition com o nome para exibir codificado (RFC 5987): ASCII simples e UTF-8 percentual. */
export function disposicaoDoArquivo(modo: "inline" | "attachment", nome: string): string {
  const ascii = nome.replace(/[^\x20-\x7e]/g, "_").replace(/[\\"]/g, "_");
  return `${modo}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}
