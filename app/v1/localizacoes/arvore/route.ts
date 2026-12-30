import { rotaDaArvoreDeLocais } from "@/lib/server/http/rotas-de-local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/localizacoes/arvore: `{ itens }` só com as raízes, filhos aninhados (query incluirInativos). */
export const GET = rotaDaArvoreDeLocais();
