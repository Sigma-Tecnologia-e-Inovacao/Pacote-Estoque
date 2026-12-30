import type { Metadata } from "next";
import "@/estoque-web/styles/index.css";

/**
 * Layout RAIZ do estoque (outro <html> e outro CSS, separados do laboratório). O Next recarrega a página
 * inteira ao passar de uma raiz para a outra, então o CSS do design system BR Inova (com regras globais de
 * html/body) nunca chega às páginas do catálogo, e o Tailwind do catálogo nunca chega ao estoque.
 */
export const metadata: Metadata = {
  title: "Estoque do Laboratório",
  description: "Estoque do Laboratório de Automação e Inovação — Calçados Beira Rio.",
  // Área interna: fora dos buscadores.
  robots: { index: false, follow: false },
};

export default function EstoqueRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
