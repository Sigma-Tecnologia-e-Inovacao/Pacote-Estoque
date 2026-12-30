import { rotasDeArquivoDeItem } from "@/lib/server/http/rotas-de-arquivo-de-item";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET (logado; `?baixar=true` força o download), POST (editor) e DELETE (editor) de /v1/itens/{id}/manual: manual do
 * item. Só PDF, até MAX_MANUAL_MB (padrão 20 MB); o tipo é conferido pelo conteúdo.
 */
export const { GET, POST, DELETE } = rotasDeArquivoDeItem("manual");
