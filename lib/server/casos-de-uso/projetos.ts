import {
  eventoDeCriacaoDeCadastro,
  eventoDeEdicaoDeCadastro,
  eventoDeExclusaoDeCadastro,
} from "@/lib/server/auditoria/cadastro";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { DuplicidadeError, ReferenciaInvalidaError } from "@/lib/server/db/erros-oracle";
import { type Projeto, textoObrigatorio } from "@/lib/server/dominio/cadastro";
import { SEM_USO, conflitoEmUso, emUso } from "@/lib/server/dominio/usos";
import { conflito, naoEncontrado } from "@/lib/server/erros/http";
import type { AlteracaoDeProjeto, FiltroDeProjeto, RepositorioDeProjetos } from "@/lib/server/repositorios/projetos";

/** Casos de uso do cadastro de Projeto (porte de `projetos.service.ts` da develop). */

export interface DepsDeProjetos {
  projetos: RepositorioDeProjetos;
  registrar: (evento: NovoEventoAuditoria | null) => Promise<void>;
}

/** Os campos de um projeto que o log compara, com seus rótulos. */
const CAMPOS_PROJETO: Record<string, string> = {
  codigo: "Código",
  nome: "Nome",
  responsavel: "Responsável",
  ativo: "Ativo",
};

const resumo = (p: Projeto) => ({ codigo: p.codigo, nome: p.nome, responsavel: p.responsavel, ativo: p.ativo });
const rotuloDoLog = (p: Projeto) => `${p.codigo} — ${p.nome}`;

function traduzirErro(erro: unknown): unknown {
  if (erro instanceof DuplicidadeError) {
    // Nome e código são únicos sem diferenciar maiúsculas: diz qual dos dois bateu.
    return conflito({
      error: "PROJETO_DUPLICADO",
      message: erro.constraint.includes("NOME") ? "Já existe um projeto com este nome." : "Já existe um projeto com este código.",
    });
  }
  return erro;
}

export function listarProjetos(deps: DepsDeProjetos, filtro: FiltroDeProjeto): Promise<Projeto[]> {
  return deps.projetos.listar(filtro);
}

export async function criarProjeto(
  deps: DepsDeProjetos,
  dados: { codigo: string; nome: string; responsavel?: string },
): Promise<Projeto> {
  try {
    const criado = await deps.projetos.criar({
      codigo: textoObrigatorio(dados.codigo, "codigo"),
      nome: textoObrigatorio(dados.nome, "nome"),
      responsavel: dados.responsavel?.trim() || null,
    });
    await deps.registrar(eventoDeCriacaoDeCadastro("projeto", criado.id, rotuloDoLog(criado), resumo(criado)));
    return criado;
  } catch (erro) {
    throw traduzirErro(erro);
  }
}

export async function atualizarProjeto(deps: DepsDeProjetos, id: number, dados: AlteracaoDeProjeto): Promise<Projeto> {
  const antes = await deps.projetos.buscarPorId(id);
  try {
    const atualizado = await deps.projetos.atualizar(id, {
      codigo: dados.codigo === undefined ? undefined : textoObrigatorio(dados.codigo, "codigo"),
      nome: dados.nome === undefined ? undefined : textoObrigatorio(dados.nome, "nome"),
      responsavel: dados.responsavel === undefined ? undefined : dados.responsavel?.trim() || null,
      ativo: dados.ativo,
    });
    if (!atualizado) throw naoEncontrado(`Projeto "${id}" não encontrado.`);
    await deps.registrar(
      eventoDeEdicaoDeCadastro(
        "projeto",
        atualizado.id,
        rotuloDoLog(atualizado),
        antes ? resumo(antes) : null,
        resumo(atualizado),
        CAMPOS_PROJETO,
      ),
    );
    return atualizado;
  } catch (erro) {
    throw traduzirErro(erro);
  }
}

/** Nunca apaga um projeto que itens ou movimentações ainda usam: responde 409 com as contagens. */
export async function excluirProjeto(deps: DepsDeProjetos, id: number): Promise<void> {
  const projeto = await deps.projetos.buscarPorId(id);
  if (!projeto) throw naoEncontrado(`Projeto "${id}" não encontrado.`);
  const rotulo = `O projeto "${projeto.codigo}"`;
  if (emUso(projeto.usos)) throw conflitoEmUso(rotulo, projeto.usos);
  try {
    await deps.projetos.remover(id);
    await deps.registrar(eventoDeExclusaoDeCadastro("projeto", id, rotuloDoLog(projeto)));
  } catch (erro) {
    // Ligado entre a checagem e a exclusão: a mesma resposta.
    if (erro instanceof ReferenciaInvalidaError) throw conflitoEmUso(rotulo, { ...SEM_USO, itens: 1 });
    throw erro;
  }
}
