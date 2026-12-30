import { obterConfig } from "@/lib/server/config";
import { EstoqueCliente } from "./estoque-cliente";

// Lê configuração em execução (limite do XML da NF-e): nada disso pode ser congelado no build.
export const dynamic = "force-dynamic";

/**
 * Toda URL de /estoque (e /estoque/itens, /estoque/entrada/nota-fiscal...) cai aqui. As telas são o app React
 * do estoque, que cuida das suas rotas internas com o react-router; o servidor só entrega a casca e a configuração.
 * Quem não tem sessão é levado ao login do próprio estoque (/estoque/login) pelas telas.
 */
export default function PaginaDoEstoque() {
  const { nfe } = obterConfig();
  return <EstoqueCliente nfeXmlLimiteKb={nfe.xmlLimiteKb} />;
}
