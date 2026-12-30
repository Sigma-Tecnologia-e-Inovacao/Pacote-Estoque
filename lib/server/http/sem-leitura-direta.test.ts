import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Rede de segurança do lint: nenhum arquivo de rota ou de lib/server lê o corpo da requisição
 * direto (request.json(), .text(), .formData(), .arrayBuffer(), .blob() ou .body). Só
 * lib/server/http/corpo.ts (JSON) e lib/server/arquivos/ (uploads em streaming) podem.
 */
const RAIZ = process.cwd();
const PERMITIDOS = [join("lib", "server", "http", "corpo.ts"), join("lib", "server", "arquivos") + sep];
const LEITURA = /\b(?:req|request)\s*\.\s*(?:json|text|formData|arrayBuffer|blob|body)\b/;

function arquivos(pasta: string): string[] {
  const saida: string[] = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) saida.push(...arquivos(caminho));
    else if (/\.(ts|tsx)$/.test(nome) && !/\.test\.tsx?$/.test(nome)) saida.push(caminho);
  }
  return saida;
}

describe("leitura do corpo", () => {
  it("só passa por lib/server/http/corpo.ts", () => {
    const culpados = [...arquivos(join(RAIZ, "app")), ...arquivos(join(RAIZ, "lib", "server"))]
      .map((c) => relative(RAIZ, c))
      .filter((c) => !PERMITIDOS.some((p) => c === p || c.startsWith(p)))
      .filter((c) => LEITURA.test(readFileSync(join(RAIZ, c), "utf8")));
    expect(culpados).toEqual([]);
  });
});
