/**
 * Único lugar de onde as telas do estoque leem configuração.
 *
 * No app único do laboratório a API é a MESMA origem (`/v1/*`), então `apiUrl` é vazio (caminho
 * relativo). O que vem do servidor em execução (hoje só o limite do XML da NF-e) chega pela página
 * `app/(estoque)/estoque/[[...caminho]]/page.tsx`, que chama `definirConfigDoEstoque` antes de
 * renderizar as telas. Nada é lido no build, nem de `import.meta.env`.
 */
export interface ConfigDoEstoque {
  /** Maior XML de NF-e que a tela de importação lê, em KB (o mesmo limite que a API impõe). */
  nfeXmlLimiteKb: number;
}

export const env = {
  /** Vazio: a API responde na mesma origem. */
  apiUrl: '',
  appName: 'Estoque do Laboratório',
  nfeXmlLimiteKb: 1024,
};

export function definirConfigDoEstoque(config: Partial<ConfigDoEstoque>): void {
  if (config.nfeXmlLimiteKb && config.nfeXmlLimiteKb > 0) env.nfeXmlLimiteKb = config.nfeXmlLimiteKb;
}
