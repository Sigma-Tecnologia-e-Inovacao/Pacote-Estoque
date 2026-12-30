"use client";

import dynamic from "next/dynamic";
import { definirConfigDoEstoque } from "@/estoque-web/config/env";

// O app do estoque só roda no navegador (react-router, localStorage, cookie de sessão): nada é renderizado no servidor.
const App = dynamic(() => import("@/estoque-web/App"), {
  ssr: false,
  loading: () => <p role="status" style={{ padding: 24, fontFamily: "sans-serif" }}>Carregando…</p>,
});

export function EstoqueCliente({ nfeXmlLimiteKb }: { nfeXmlLimiteKb: number }) {
  // Antes de montar as telas (o módulo do app só é carregado depois): idempotente, sem efeito colateral além do objeto de config.
  definirConfigDoEstoque({ nfeXmlLimiteKb });
  return <App />;
}
