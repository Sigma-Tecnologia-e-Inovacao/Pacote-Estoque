import "server-only";

import { registrarEvento } from "@/lib/server/auditoria/registrar";
import { rota } from "@/lib/server/auth/rota";
import {
  type DepsDeLocais,
  arvoreDeLocais,
  atualizarLocal,
  atualizarTipoDeLocal,
  criarLocal,
  criarTipoDeLocal,
  excluirLocal,
  listarLocais,
  listarTiposDeLocal,
  moverLocal,
} from "@/lib/server/casos-de-uso/locais";
import { repositorioDeLocais } from "@/lib/server/repositorios/locais";
import {
  esquemaDeAlteracaoDeLocal,
  esquemaDeAlteracaoDeTipoDeLocal,
  esquemaDeIncluirInativos,
  esquemaDeListaDeLocais,
  esquemaDeMoverLocal,
  esquemaDeNovoLocal,
  esquemaDeNovoTipoDeLocal,
} from "@/lib/server/validacao/locais";
import { queryComoObjeto, validar, validarId } from "@/lib/server/validacao/validar";
import { lerCorpoJson } from "./corpo";
import { dtoDeLocal, dtoDeNoDeLocal, dtoDeTipoDeLocal } from "./dtos-local";

/**
 * Route Handlers da árvore de locais (`/v1/localizacoes/**`) e dos tipos (`/v1/local-tipos/**`),
 * montados aqui e reexportados por cada `route.ts`. Perfil pela regra padrão (ler: Visualizador;
 * gravar: Editor), exceto mover (Admin, na rota) e `ativo` no PATCH (Admin, no caso de uso).
 */

type Contexto = { params: Promise<{ id: string }> };

/** Os casos de uso de locais ligados ao Oracle. */
export function depsDeLocais(): DepsDeLocais {
  return { locais: repositorioDeLocais, registrar: registrarEvento };
}

export function rotasDaColecaoDeLocais() {
  return {
    GET: rota({}, async ({ req }) => {
      const filtro = validar(esquemaDeListaDeLocais, queryComoObjeto(req.url));
      return Response.json((await listarLocais(depsDeLocais(), filtro)).map(dtoDeLocal));
    }),
    POST: rota({}, async ({ req }) => {
      const dados = validar(esquemaDeNovoLocal, await lerCorpoJson(req));
      return Response.json(dtoDeLocal(await criarLocal(depsDeLocais(), dados)), { status: 201 });
    }),
  };
}

export function rotaDaArvoreDeLocais() {
  return rota({}, async ({ req }) => {
    const { incluirInativos } = validar(esquemaDeIncluirInativos, queryComoObjeto(req.url));
    return Response.json({ itens: (await arvoreDeLocais(depsDeLocais(), { incluirInativos })).map(dtoDeNoDeLocal) });
  });
}

export function rotasDoLocal() {
  return {
    PATCH: rota<Contexto>({}, async ({ req, usuario, contexto }) => {
      const id = validarId((await contexto.params).id);
      const dados = validar(esquemaDeAlteracaoDeLocal, await lerCorpoJson(req));
      return Response.json(dtoDeLocal(await atualizarLocal(depsDeLocais(), id, dados, usuario.perfil)));
    }),
    DELETE: rota<Contexto>({}, async ({ contexto }) => {
      await excluirLocal(depsDeLocais(), validarId((await contexto.params).id));
      return new Response(null, { status: 204 });
    }),
  };
}

export function rotaDeMoverLocal() {
  return rota<Contexto>({ perfil: "ADMIN" }, async ({ req, contexto }) => {
    const id = validarId((await contexto.params).id);
    const { paiId } = validar(esquemaDeMoverLocal, await lerCorpoJson(req));
    return Response.json(dtoDeLocal(await moverLocal(depsDeLocais(), id, paiId)));
  });
}

export function rotasDaColecaoDeTiposDeLocal() {
  return {
    GET: rota({}, async ({ req }) => {
      const { incluirInativos } = validar(esquemaDeIncluirInativos, queryComoObjeto(req.url));
      return Response.json({ itens: (await listarTiposDeLocal(depsDeLocais(), { incluirInativos })).map(dtoDeTipoDeLocal) });
    }),
    POST: rota({}, async ({ req }) => {
      const dados = validar(esquemaDeNovoTipoDeLocal, await lerCorpoJson(req));
      return Response.json(dtoDeTipoDeLocal(await criarTipoDeLocal(depsDeLocais(), dados)), { status: 201 });
    }),
  };
}

export function rotasDoTipoDeLocal() {
  return {
    PATCH: rota<Contexto>({}, async ({ req, usuario, contexto }) => {
      const id = validarId((await contexto.params).id);
      const dados = validar(esquemaDeAlteracaoDeTipoDeLocal, await lerCorpoJson(req));
      return Response.json(dtoDeTipoDeLocal(await atualizarTipoDeLocal(depsDeLocais(), id, dados, usuario.perfil)));
    }),
  };
}
