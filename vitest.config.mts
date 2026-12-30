import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const raiz = (caminho: string) => fileURLToPath(new URL(caminho, import.meta.url));

/**
 * Dois projetos de teste:
 *  - `servidor`: funções puras e a API nativa de lib/ (ambiente node; os de integração só rodam com RODAR_TESTES_ORACLE=1);
 *  - `estoque`: as telas do estoque (estoque-web/), em jsdom, com o design system BR Inova transformado pelo Vite.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": raiz("./"),
      // O pacote só existe para barrar importação no cliente; nos testes vira vazio.
      "server-only": raiz("./lib/server/testes/server-only-vazio.ts"),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "servidor",
          environment: "node",
          include: ["lib/**/*.test.ts", "scripts/**/*.test.ts"],
        },
      },
      {
        extends: true,
        // O tsconfig usa jsx "preserve" (é o Next quem compila); nos testes o compilador do Vitest compila o JSX sozinho.
        oxc: { jsx: { runtime: "automatic" } },
        test: {
          name: "estoque",
          environment: "jsdom",
          setupFiles: ["./estoque-web/test/setup.ts"],
          include: ["estoque-web/**/*.test.{ts,tsx}"],
          css: false,
          // O design system é JSX (pacote local): o Vite precisa transformá-lo em vez de entregá-lo ao Node como está.
          server: { deps: { inline: ["br-inova-design-system"] } },
        },
      },
    ],
  },
});
