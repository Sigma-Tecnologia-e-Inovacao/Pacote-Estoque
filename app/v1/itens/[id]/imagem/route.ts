import { rotasDeArquivoDeItem } from "@/lib/server/http/rotas-de-arquivo-de-item";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET (logado), POST (editor) e DELETE (editor) de /v1/itens/{id}/imagem: imagem do item. JPG, PNG ou WebP, até
 * MAX_IMAGEM_MB (padrão 5 MB); o tipo é conferido pelo conteúdo.
 */
export const { GET, POST, DELETE } = rotasDeArquivoDeItem("imagem");
