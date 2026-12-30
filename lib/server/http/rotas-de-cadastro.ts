import "server-only";

import { depsDeCadastros, depsDeCategorias, depsDeProjetos } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { atualizarCadastro, criarCadastro, excluirCadastro, listarCadastros } from "@/lib/server/casos-de-uso/cadastros";
import { atualizarCategoria, criarCategoria, excluirCategoria, listarCategorias } from "@/lib/server/casos-de-uso/categorias";
import { atualizarProjeto, criarProjeto, excluirProjeto, listarProjetos } from "@/lib/server/casos-de-uso/projetos";
import type { Categoria } from "@/lib/server/dominio/categoria";
import { type Cadastro, type DefinicaoDeCadastro, type Projeto } from "@/lib/server/dominio/cadastro";
import {
  esquemaDeAlteracaoDeCadastro,
  esquemaDeAlteracaoDeCategoria,
  esquemaDeAlteracaoDeProjeto,
  esquemaDeListaDeCadastro,
  esquemaDeListaDeCategoria,
  esquemaDeListaDeProjeto,
  esquemaDeNovoCadastro,
  esquemaDeNovaCategoria,
  esquemaDeNovoProjeto,
} from "@/lib/server/validacao/cadastros";
import { queryComoObjeto, validar, validarId } from "@/lib/server/validacao/validar";
import { lerCorpoJson } from "./corpo";

/**
 * Os Route Handlers dos cadastros de apoio, montados uma vez só e reexportados por cada
 * `app/v1/<recurso>/route.ts` (os cinco tinham o mesmo controller na develop). Permissão pela regra
 * padrão: ler exige Visualizador; criar, editar e excluir exigem Editor.
 */

type Contexto = { params: Promise<{ id: string }> };

const dtoDeCadastro = (c: Cadastro) => ({
  id: c.id,
  nome: c.nome,
  ativo: c.ativo,
  ...(c.fracionavel === undefined ? {} : { fracionavel: c.fracionavel }),
  usos: c.usos,
});

/** CategoriaResponseDto da mesclagem: com slug, uso, equipamentos do catálogo e a data de cadastro. */
const dtoDeCategoria = (c: Categoria) => ({
  id: c.id,
  nome: c.nome,
  ativo: c.ativo,
  slug: c.slug,
  uso: c.uso,
  usos: c.usos,
  equipamentos: c.equipamentos,
  criadoEm: c.criadoEm,
});

const dtoDeProjeto = (p: Projeto) => ({
  id: p.id,
  codigo: p.codigo,
  nome: p.nome,
  responsavel: p.responsavel,
  ativo: p.ativo,
  usos: p.usos,
});

/** `GET` e `POST` de `/v1/<recurso>`. */
export function rotasDaColecao(def: DefinicaoDeCadastro) {
  return {
    GET: rota({}, async ({ req }) => {
      const filtro = validar(esquemaDeListaDeCadastro(def), queryComoObjeto(req.url));
      return Response.json((await listarCadastros(depsDeCadastros(), def, filtro)).map(dtoDeCadastro));
    }),
    POST: rota({}, async ({ req }) => {
      const dados = validar(esquemaDeNovoCadastro(def), await lerCorpoJson(req)) as { nome: string; fracionavel?: boolean };
      return Response.json(dtoDeCadastro(await criarCadastro(depsDeCadastros(), def, dados)), { status: 201 });
    }),
  };
}

/** `PATCH` e `DELETE` de `/v1/<recurso>/{id}`. */
export function rotasDoItem(def: DefinicaoDeCadastro) {
  return {
    PATCH: rota<Contexto>({}, async ({ req, contexto }) => {
      const id = validarId((await contexto.params).id);
      const dados = validar(esquemaDeAlteracaoDeCadastro(def), await lerCorpoJson(req)) as {
        nome?: string;
        ativo?: boolean;
        fracionavel?: boolean;
      };
      return Response.json(dtoDeCadastro(await atualizarCadastro(depsDeCadastros(), def, id, dados)));
    }),
    DELETE: rota<Contexto>({}, async ({ contexto }) => {
      await excluirCadastro(depsDeCadastros(), def, validarId((await contexto.params).id));
      return new Response(null, { status: 204 });
    }),
  };
}

export function rotasDaColecaoDeProjetos() {
  return {
    GET: rota({}, async ({ req }) => {
      const filtro = validar(esquemaDeListaDeProjeto, queryComoObjeto(req.url));
      return Response.json((await listarProjetos(depsDeProjetos(), filtro)).map(dtoDeProjeto));
    }),
    POST: rota({}, async ({ req }) => {
      const dados = validar(esquemaDeNovoProjeto, await lerCorpoJson(req));
      return Response.json(dtoDeProjeto(await criarProjeto(depsDeProjetos(), dados)), { status: 201 });
    }),
  };
}

export function rotasDoItemDeProjetos() {
  return {
    PATCH: rota<Contexto>({}, async ({ req, contexto }) => {
      const id = validarId((await contexto.params).id);
      const dados = validar(esquemaDeAlteracaoDeProjeto, await lerCorpoJson(req));
      return Response.json(dtoDeProjeto(await atualizarProjeto(depsDeProjetos(), id, dados)));
    }),
    DELETE: rota<Contexto>({}, async ({ contexto }) => {
      await excluirProjeto(depsDeProjetos(), validarId((await contexto.params).id));
      return new Response(null, { status: 204 });
    }),
  };
}

export function rotasDaColecaoDeCategorias() {
  return {
    GET: rota({}, async ({ req }) => {
      const filtro = validar(esquemaDeListaDeCategoria, queryComoObjeto(req.url));
      return Response.json((await listarCategorias(depsDeCategorias(), filtro)).map(dtoDeCategoria));
    }),
    POST: rota({}, async ({ req }) => {
      const dados = validar(esquemaDeNovaCategoria, await lerCorpoJson(req));
      return Response.json(dtoDeCategoria(await criarCategoria(depsDeCategorias(), dados)), { status: 201 });
    }),
  };
}

export function rotasDoItemDeCategorias() {
  return {
    PATCH: rota<Contexto>({}, async ({ req, contexto }) => {
      const id = validarId((await contexto.params).id);
      const dados = validar(esquemaDeAlteracaoDeCategoria, await lerCorpoJson(req));
      return Response.json(dtoDeCategoria(await atualizarCategoria(depsDeCategorias(), id, dados)));
    }),
    DELETE: rota<Contexto>({}, async ({ contexto }) => {
      await excluirCategoria(depsDeCategorias(), validarId((await contexto.params).id));
      return new Response(null, { status: 204 });
    }),
  };
}
