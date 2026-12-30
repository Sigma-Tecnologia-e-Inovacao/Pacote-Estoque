import {
  CAMPOS_NOME_ATIVO,
  eventoDeCriacaoDeCadastro,
  eventoDeEdicaoDeCadastro,
  eventoDeExclusaoDeCadastro,
} from "@/lib/server/auditoria/cadastro";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { DuplicidadeError, ReferenciaInvalidaError, UnidadeComQuantidadeFracionadaError } from "@/lib/server/db/erros-oracle";
import { type Cadastro, type DefinicaoDeCadastro, nomeValido } from "@/lib/server/dominio/cadastro";
import { nomeDeMedidaContinua } from "@/lib/server/dominio/quantidade";
import { SEM_USO, conflitoEmUso, emUso } from "@/lib/server/dominio/usos";
import { conflito, naoEncontrado } from "@/lib/server/erros/http";
import type { FiltroDeCadastro, RepositorioDeCadastros } from "@/lib/server/repositorios/cadastros";

/**
 * Casos de uso dos cadastros simples: fabricante, localização e unidade (porte dos `*.service.ts`
 * da develop, que repetiam as mesmas regras; a categoria, que tem slug e uso, é a de categorias.ts). Dependem só de portas.
 * Nunca excluem um cadastro que itens ainda usam: respondem 409 com as contagens.
 */

export interface DepsDeCadastros {
  cadastros: RepositorioDeCadastros;
  registrar: (evento: NovoEventoAuditoria | null) => Promise<void>;
}

const camposDoLog = (def: DefinicaoDeCadastro): Record<string, string> =>
  def.temFracionavel ? { ...CAMPOS_NOME_ATIVO, fracionavel: "Permite fração" } : CAMPOS_NOME_ATIVO;

/** Os campos que o log compara de um registro. */
const resumoDoRegistro = (c: Cadastro) => ({
  nome: c.nome,
  ativo: c.ativo,
  ...(c.fracionavel === undefined ? {} : { fracionavel: c.fracionavel }),
});

function traduzirErro(def: DefinicaoDeCadastro, erro: unknown): unknown {
  if (erro instanceof UnidadeComQuantidadeFracionadaError) {
    return conflito({
      error: "UNIDADE_COM_QUANTIDADE_FRACIONADA",
      message: `Há itens em ${erro.unidade} com saldo ou movimentação fracionada: a unidade não pode voltar a aceitar só números inteiros.`,
      unidade: erro.unidade,
    });
  }
  if (erro instanceof DuplicidadeError) {
    return conflito({ error: def.duplicada.error, message: def.duplicada.message });
  }
  return erro;
}

export function listarCadastros(deps: DepsDeCadastros, def: DefinicaoDeCadastro, filtro: FiltroDeCadastro): Promise<Cadastro[]> {
  return deps.cadastros.listar(def, filtro);
}

export async function criarCadastro(
  deps: DepsDeCadastros,
  def: DefinicaoDeCadastro,
  dados: { nome: string; fracionavel?: boolean },
): Promise<Cadastro> {
  try {
    const nome = nomeValido(dados.nome, def.rotulo);
    // Unidade sem `fracionavel`: medida contínua conhecida (M, KG, L...) nasce fracionável; as demais, só inteiras.
    const fracionavel = def.temFracionavel ? (dados.fracionavel ?? nomeDeMedidaContinua(nome)) : undefined;
    const criado = await deps.cadastros.criar(def, { nome, fracionavel });
    await deps.registrar(eventoDeCriacaoDeCadastro(def.tipo, criado.id, criado.nome, resumoDoRegistro(criado)));
    return criado;
  } catch (erro) {
    throw traduzirErro(def, erro);
  }
}

export async function atualizarCadastro(
  deps: DepsDeCadastros,
  def: DefinicaoDeCadastro,
  id: number,
  dados: { nome?: string; ativo?: boolean; fracionavel?: boolean },
): Promise<Cadastro> {
  // A versão anterior, só para dizer no log o que mudou.
  const antes = await deps.cadastros.buscarPorId(def, id);
  try {
    const atualizado = await deps.cadastros.atualizar(def, id, {
      nome: dados.nome === undefined ? undefined : nomeValido(dados.nome, def.rotulo),
      ativo: dados.ativo,
      fracionavel: def.temFracionavel ? dados.fracionavel : undefined,
    });
    if (!atualizado) throw naoEncontrado(def.naoEncontrada(id));
    await deps.registrar(
      eventoDeEdicaoDeCadastro(
        def.tipo,
        atualizado.id,
        atualizado.nome,
        antes ? resumoDoRegistro(antes) : null,
        resumoDoRegistro(atualizado),
        camposDoLog(def),
      ),
    );
    return atualizado;
  } catch (erro) {
    throw traduzirErro(def, erro);
  }
}

/** Nunca apaga o que itens ainda usam, nem nada relacionado: responde 409 com as contagens. */
export async function excluirCadastro(deps: DepsDeCadastros, def: DefinicaoDeCadastro, id: number): Promise<void> {
  const cadastro = await deps.cadastros.buscarPorId(def, id);
  if (!cadastro) throw naoEncontrado(def.naoEncontrada(id));
  const rotulo = `${def.rotuloComArtigo} "${cadastro.nome}"`;
  if (emUso(cadastro.usos)) throw conflitoEmUso(rotulo, cadastro.usos);
  try {
    await deps.cadastros.remover(def, id);
    await deps.registrar(eventoDeExclusaoDeCadastro(def.tipo, id, cadastro.nome));
  } catch (erro) {
    // Um item foi ligado entre a checagem e a exclusão: a mesma resposta.
    if (erro instanceof ReferenciaInvalidaError) throw conflitoEmUso(rotulo, { ...SEM_USO, itens: 1 });
    throw erro;
  }
}
