import {
  eventoDeCriacaoDeLocal,
  eventoDeCriacaoDeTipoDeLocal,
  eventoDeEdicaoDeLocal,
  eventoDeEdicaoDeTipoDeLocal,
  eventoDeExclusaoDeLocal,
} from "@/lib/server/auditoria/local";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { CodigoImutavelError, DuplicidadeError, ReferenciaInvalidaError, ViolacaoCheckError } from "@/lib/server/db/erros-oracle";
import {
  type ViolacaoLocal,
  avaliarCriacao,
  avaliarInativacao,
  avaliarMovimento,
  avaliarReativacao,
  avaliarRenomeacao,
  descendentesDe,
  filhosAtivosDe,
  normalizarCodigo,
  normalizarSigla,
  siglaValida,
  sugerirCodigo,
} from "@/lib/server/dominio/local";
import { type NoDeLocal, type VisaoDeLocal, filtrarLocais, montarArvore, visoesDosLocais } from "@/lib/server/dominio/local-arvore";
import { type Perfil, podeAtuarComo } from "@/lib/server/dominio/perfil";
import { conflitoEmUso, emUso } from "@/lib/server/dominio/usos";
import { ErroHttp, acessoNegado, conflito, naoEncontrado, naoProcessavel, requisicaoInvalida } from "@/lib/server/erros/http";
import type { OperacoesDeLocais, RepositorioDeLocais, TipoDeLocalComUsos } from "@/lib/server/repositorios/locais";

/**
 * Casos de uso da árvore de locais e dos tipos de local (endereçamento, etapa 1). As regras são do
 * domínio (`dominio/local.ts`); aqui se lê o estado, aplica a regra, grava e registra o evento
 * (só DEPOIS do sucesso). Perfis: Visualizador lê (regra da rota), Editor cria e renomeia, Admin move
 * (perfil da rota) e inativa/reativa (`ativo` no PATCH, conferido aqui). Nenhum erro do banco vira
 * 500: `traduzirErroDeLocal` dá a cada constraint a mensagem do contrato.
 */

export interface DepsDeLocais {
  locais: RepositorioDeLocais;
  registrar: (evento: NovoEventoAuditoria | null) => Promise<void>;
}

/** Quantas vezes tentar outro número da sequência quando o código sugerido já existe. */
const TENTATIVAS_DE_CODIGO = 5;

const MSG = {
  duplicada: "Já existe um local com este nome no mesmo nível da árvore.",
  codigoDuplicado: "Já existe uma localização com este código.",
  comFilhos: "A localização tem locais dentro dela.",
  naoEncontrada: (id: number) => `Localização "${id}" não encontrada.`,
  tipoNaoEncontrado: (id: number) => `Tipo de local "${id}" não encontrado.`,
};

const erro422 = (error: string, message: string) => naoProcessavel({ error, message });

/** Cada violação do domínio com o código e a mensagem do contrato. */
function violacaoParaHttp(v: ViolacaoLocal): ErroHttp {
  switch (v.codigo) {
    case "NOME_INVALIDO":
      return requisicaoInvalida({ error: "VALIDACAO", message: "O nome não pode ficar vazio, passar de 120 caracteres nem ter o caractere '>' (ele separa os níveis do caminho)." });
    case "CODIGO_INVALIDO":
      return erro422("CODIGO_INVALIDO", "O código deve ter de 2 a 20 caracteres (letras, números e hífen), começando por letra ou número.");
    case "CODIGO_RESERVADO":
      return erro422("CODIGO_RESERVADO", "Códigos no formato END-<número> são reservados ao sistema. Use outro código ou deixe em branco para gerar.");
    case "PAI_INEXISTENTE":
      return erro422("PAI_INEXISTENTE", "O local pai escolhido não existe.");
    case "PAI_INATIVO":
      return erro422("PAI_INATIVO", "O local pai escolhido está inativo.");
    case "PAI_DE_SISTEMA":
      return erro422("PAI_DE_SISTEMA", "Locais de sistema não recebem locais dentro deles.");
    case "PAI_COM_SALDO":
      return erro422("PAI_COM_SALDO", "O local pai tem itens guardados. Transfira os itens antes de colocar ou reativar locais dentro dele.");
    case "NOME_DUPLICADO_NO_PAI":
      return conflito({ error: "LOCALIZACAO_DUPLICADA", message: MSG.duplicada });
    case "LOCAL_DE_SISTEMA":
      return erro422("LOCAL_DE_SISTEMA", "Locais de sistema não podem ser movidos, renomeados, inativados nem excluídos.");
    case "SEM_MUDANCA":
      return erro422("SEM_MUDANCA", "A localização já está nesse lugar.");
    case "PAI_E_O_PROPRIO":
      return erro422("PAI_E_O_PROPRIO", "Uma localização não pode ficar dentro dela mesma.");
    case "PAI_E_DESCENDENTE":
      return erro422("PAI_E_DESCENDENTE", "Uma localização não pode ficar dentro de um local que está dentro dela.");
    case "TEM_FILHOS_ATIVOS":
      return erro422("LOCAL_COM_FILHOS_ATIVOS", "A localização tem locais ativos dentro dela. Inative ou mova esses locais antes.");
    case "TEM_SALDO":
      return conflito({ error: "LOCAL_COM_SALDO", message: "A localização tem itens guardados. Transfira os itens antes de inativá-la." });
    case "JA_INATIVO":
    case "JA_ATIVO":
      // Quem chama trata como "nada a fazer"; aqui só por completude.
      return erro422("SEM_MUDANCA", "A localização já está nesse estado.");
  }
}

/** Erros do banco (por nome de constraint) com a mensagem do contrato; o resto volta intacto. */
export function traduzirErroDeLocal(erro: unknown): unknown {
  if (erro instanceof DuplicidadeError) {
    switch (erro.constraint) {
      case "UK_LOC_NOME_PAI":
      case "UK_LOC_NOME_LOWER":
        return conflito({ error: "LOCALIZACAO_DUPLICADA", message: MSG.duplicada });
      case "UK_LOC_CODIGO":
        return conflito({ error: "CODIGO_DUPLICADO", message: MSG.codigoDuplicado });
      case "UK_LTP_NOME_LOWER":
        return conflito({ error: "LOCAL_TIPO_DUPLICADO", message: "Já existe um tipo de local com este nome." });
      case "UK_LTP_SIGLA":
        return conflito({ error: "SIGLA_DUPLICADA", message: "Já existe um tipo de local com esta sigla." });
    }
  }
  if (erro instanceof ReferenciaInvalidaError) {
    if (erro.constraint === "FK_LAB_EST_LOCALIZACAO_PAI") {
      return erro.tipo === "FILHO_EXISTENTE"
        ? conflito({ error: "LOCAL_COM_FILHOS", message: MSG.comFilhos })
        : violacaoParaHttp({ codigo: "PAI_INEXISTENTE" });
    }
    if (erro.constraint === "FK_LAB_EST_LOCALIZACAO_TIPO" && erro.tipo === "PAI_INEXISTENTE") {
      return naoEncontrado({ error: "LOCAL_TIPO_NAO_ENCONTRADO", message: "O tipo de local escolhido não existe." });
    }
  }
  if (erro instanceof CodigoImutavelError) {
    return erro422("CODIGO_IMUTAVEL", "O código da localização não pode ser alterado.");
  }
  if (erro instanceof ViolacaoCheckError) {
    switch (erro.constraint) {
      case "CK_LOC_PAI_PROPRIO":
        return violacaoParaHttp({ codigo: "PAI_E_O_PROPRIO" });
      case "CK_LOC_SISTEMA_RAIZ":
        return violacaoParaHttp({ codigo: "LOCAL_DE_SISTEMA" });
      case "CK_LOC_CODIGO":
        return violacaoParaHttp({ codigo: "CODIGO_INVALIDO" });
      case "CK_LTP_SIGLA":
        return siglaInvalida();
    }
  }
  return erro;
}

const siglaInvalida = () => erro422("SIGLA_INVALIDA", "A sigla deve ter de 2 a 4 letras, sem números, e não pode ser END.");

/** Envolve um caso de uso: qualquer erro do banco sai com a resposta do contrato. */
async function comTraducao<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (erro) {
    throw traduzirErroDeLocal(erro);
  }
}

const textoOuNulo = (t: string | null | undefined): string | null | undefined => (t === undefined ? undefined : t?.trim() || null);

const exigirAdmin = (perfil: Perfil, oque: string) => {
  if (!podeAtuarComo(perfil, "ADMIN")) throw acessoNegado(`Só o administrador ${oque}.`);
};

// ---------- leitura ----------

async function todasAsVisoes(locais: OperacoesDeLocais): Promise<VisaoDeLocal[]> {
  return visoesDosLocais(await locais.listar());
}

async function visaoDe(locais: OperacoesDeLocais, id: number): Promise<{ local: VisaoDeLocal; pai: string | null; todas: VisaoDeLocal[] }> {
  const todas = await todasAsVisoes(locais);
  const local = todas.find((l) => l.id === id);
  if (!local) throw naoEncontrado({ error: "LOCALIZACAO_NAO_ENCONTRADA", message: MSG.naoEncontrada(id) });
  const pai = local.paiId === null ? null : (todas.find((l) => l.id === local.paiId)?.caminho ?? null);
  return { local, pai, todas };
}

export async function listarLocais(deps: DepsDeLocais, filtro: { ativo?: boolean; busca?: string }): Promise<VisaoDeLocal[]> {
  return filtrarLocais(await todasAsVisoes(deps.locais), filtro);
}

export async function arvoreDeLocais(deps: DepsDeLocais, opcoes: { incluirInativos: boolean }): Promise<NoDeLocal[]> {
  return montarArvore(await todasAsVisoes(deps.locais), opcoes);
}

// ---------- locais ----------

/**
 * Gravações que dependem da árvore (criar, alterar, mover): leitura, regra e gravação acontecem
 * DENTRO de `serializado` (transação com a árvore travada para escrita), e o evento do log só é
 * registrado depois do commit.
 */
async function gravarSerializado<T>(
  deps: DepsDeLocais,
  fn: (locais: OperacoesDeLocais) => Promise<{ resultado: T; evento: NovoEventoAuditoria | null }>,
): Promise<T> {
  const { resultado, evento } = await deps.locais.serializado(fn);
  await deps.registrar(evento);
  return resultado;
}

async function exigirTipoAtivo(locais: OperacoesDeLocais, tipoId: number): Promise<TipoDeLocalComUsos> {
  const tipo = await locais.buscarTipo(tipoId);
  if (!tipo) throw naoEncontrado({ error: "LOCAL_TIPO_NAO_ENCONTRADO", message: MSG.tipoNaoEncontrado(tipoId) });
  if (!tipo.ativo) throw erro422("LOCAL_TIPO_INATIVO", "O tipo de local escolhido está inativo.");
  return tipo;
}

export interface DadosDeNovoLocal {
  nome: string;
  paiId?: number | null;
  tipoId?: number | null;
  codigo?: string;
  descricao?: string | null;
}

export function criarLocal(deps: DepsDeLocais, dados: DadosDeNovoLocal): Promise<VisaoDeLocal> {
  return comTraducao(() => gravarSerializado(deps, async (locais) => {
    const nome = dados.nome.trim();
    const paiId = dados.paiId ?? null;
    const tipo = dados.tipoId == null ? null : await exigirTipoAtivo(locais, dados.tipoId);
    const pai = paiId === null ? null : await locais.buscarPorId(paiId);
    const paiTemSaldo = pai ? await locais.temSaldo(pai.id) : false;
    const codigoDigitado = dados.codigo === undefined || dados.codigo.trim() === "" ? undefined : dados.codigo;
    // O nome é único entre os ATIVOS do mesmo pai (UK_LOC_NOME_PAI garante no banco; aqui a mensagem vem antes).
    const irmaosAtivos = (await locais.listar()).filter((l) => l.paiId === paiId && l.ativo);
    const violacao = avaliarCriacao({ paiId, pai, irmaosAtivos, nome, codigo: codigoDigitado, paiTemSaldo });
    if (violacao) throw violacaoParaHttp(violacao);

    const base = { nome, paiId, tipoId: tipo?.id ?? null, descricao: textoOuNulo(dados.descricao) ?? null };
    let id: number | null = null;
    if (codigoDigitado !== undefined) {
      id = await locais.criar({ ...base, codigo: normalizarCodigo(codigoDigitado) });
    } else {
      // O número vem SEMPRE de SEQ_LOC_CODIGO; se o código já existir (digitado antes por alguém), tenta o próximo.
      for (let tentativa = 1; id === null; tentativa++) {
        const codigo = sugerirCodigo(tipo?.sigla ?? null, await locais.proximoNumeroDoCodigo());
        try {
          id = await locais.criar({ ...base, codigo });
        } catch (erro) {
          if (!(erro instanceof DuplicidadeError && erro.constraint === "UK_LOC_CODIGO") || tentativa >= TENTATIVAS_DE_CODIGO) throw erro;
        }
      }
    }

    const criado = await visaoDe(locais, id);
    return { resultado: criado.local, evento: eventoDeCriacaoDeLocal(criado.local, criado.pai) };
  }));
}

export interface DadosDeAlteracaoDeLocal {
  nome?: string;
  descricao?: string | null;
  tipoId?: number | null;
  ativo?: boolean;
}

/** Nome, descrição e tipo: Editor. `ativo` (inativar/reativar): só Admin. O código nunca muda. */
export async function atualizarLocal(deps: DepsDeLocais, id: number, dados: DadosDeAlteracaoDeLocal, perfil: Perfil): Promise<VisaoDeLocal> {
  return comTraducao(() => gravarSerializado(deps, async (locais) => {
    const antes = await visaoDe(locais, id);
    const { local, todas } = antes;
    // 404 antes de 403 (como antes da trava): o local precisa existir para a regra de perfil fazer sentido.
    if (dados.ativo !== undefined) exigirAdmin(perfil, "inativa ou reativa uma localização");

    const nome = dados.nome?.trim();
    const renomear = nome !== undefined && nome !== local.nome;
    if (renomear) {
      const v = avaliarRenomeacao({ local, nome, irmaosAtivos: todas.filter((l) => l.paiId === local.paiId && l.ativo && l.id !== local.id) });
      if (v) throw violacaoParaHttp(v);
    }
    if (dados.tipoId != null && dados.tipoId !== local.localTipoId) await exigirTipoAtivo(locais, dados.tipoId);

    if (dados.ativo === false && local.ativo) {
      const v = avaliarInativacao({ local, temFilhosAtivos: filhosAtivosDe(todas, id).length > 0, temSaldo: await locais.temSaldo(local.id) });
      if (v) throw violacaoParaHttp(v);
    }
    if (dados.ativo === true && !local.ativo) {
      const pai = local.paiId === null ? null : (todas.find((l) => l.id === local.paiId) ?? null);
      // Enquanto o filho estava inativo o pai virou folha e pode ter recebido itens: reativar barra igual a criar e mover.
      const paiTemSaldo = pai ? await locais.temSaldo(pai.id) : false;
      const irmaosAtivos = todas.filter((l) => l.paiId === local.paiId && l.ativo && l.id !== local.id);
      const v = avaliarReativacao({ local, pai, irmaosAtivos, paiTemSaldo });
      if (v) throw violacaoParaHttp(v);
    }

    await locais.atualizar(id, { nome: renomear ? nome : undefined, descricao: textoOuNulo(dados.descricao), tipoId: dados.tipoId });
    if (dados.ativo !== undefined && dados.ativo !== local.ativo) await locais.definirAtivo(id, dados.ativo);

    const depois = await visaoDe(locais, id);
    return { resultado: depois.local, evento: eventoDeEdicaoDeLocal(antes, depois) };
  }));
}

/** Trocar o pai (só Admin, pela rota). `null` = virar raiz. Não mexe em estoque. */
export function moverLocal(deps: DepsDeLocais, id: number, paiId: number | null): Promise<VisaoDeLocal> {
  // A árvore é lida DEPOIS da trava: dois "mover" ao mesmo tempo (A->B e B->A) não gravam ciclo.
  return comTraducao(() => gravarSerializado(deps, async (locais) => {
    const antes = await visaoDe(locais, id);
    const { local, todas } = antes;
    const novoPai = paiId === null ? null : (todas.find((l) => l.id === paiId) ?? null);
    const v = avaliarMovimento({
      local,
      novoPaiId: paiId,
      novoPai,
      descendentesIds: descendentesDe(todas, id),
      irmaosAtivosDoDestino: todas.filter((l) => l.paiId === paiId && l.ativo),
      novoPaiTemSaldo: novoPai ? await locais.temSaldo(novoPai.id) : false,
    });
    if (v) throw violacaoParaHttp(v);

    await locais.mover(id, paiId);
    const depois = await visaoDe(locais, id);
    return { resultado: depois.local, evento: eventoDeEdicaoDeLocal(antes, depois) };
  }));
}

/** Só local nunca usado (sem itens), sem locais dentro e que não é de sistema. */
export function excluirLocal(deps: DepsDeLocais, id: number): Promise<void> {
  return comTraducao(async () => {
    const { local, todas } = await visaoDe(deps.locais, id);
    if (local.sistema) throw violacaoParaHttp({ codigo: "LOCAL_DE_SISTEMA" });
    if (todas.some((l) => l.paiId === id)) throw conflito({ error: "LOCAL_COM_FILHOS", message: MSG.comFilhos });
    const rotulo = `A localização "${local.nome}"`;
    if (emUso(local.usos)) throw conflitoEmUso(rotulo, local.usos);
    try {
      await deps.locais.remover(id);
    } catch (erro) {
      // Um item ligado por outra FK entre a checagem e a exclusão: a mesma resposta de "em uso".
      if (erro instanceof ReferenciaInvalidaError && erro.constraint !== "FK_LAB_EST_LOCALIZACAO_PAI") {
        throw conflitoEmUso(rotulo, { itens: 1, movimentacoes: 0 });
      }
      throw erro;
    }
    await deps.registrar(eventoDeExclusaoDeLocal(local));
  });
}

// ---------- tipos ----------

function siglaDoCorpo(sigla: string | null | undefined): string | null | undefined {
  if (sigla === undefined) return undefined;
  const s = sigla === null ? "" : normalizarSigla(sigla);
  if (s === "") return null;
  if (!siglaValida(s)) throw siglaInvalida();
  return s;
}

async function exigirTipo(deps: DepsDeLocais, id: number): Promise<TipoDeLocalComUsos> {
  const tipo = await deps.locais.buscarTipo(id);
  if (!tipo) throw naoEncontrado({ error: "LOCAL_TIPO_NAO_ENCONTRADO", message: MSG.tipoNaoEncontrado(id) });
  return tipo;
}

export async function listarTiposDeLocal(deps: DepsDeLocais, opcoes: { incluirInativos: boolean }): Promise<TipoDeLocalComUsos[]> {
  const tipos = await deps.locais.listarTipos();
  return opcoes.incluirInativos ? tipos : tipos.filter((t) => t.ativo);
}

export function criarTipoDeLocal(deps: DepsDeLocais, dados: { nome: string; sigla?: string | null }): Promise<TipoDeLocalComUsos> {
  return comTraducao(async () => {
    const id = await deps.locais.criarTipo({ nome: dados.nome.trim(), sigla: siglaDoCorpo(dados.sigla) ?? null });
    const criado = await exigirTipo(deps, id);
    await deps.registrar(eventoDeCriacaoDeTipoDeLocal(criado));
    return criado;
  });
}

export function atualizarTipoDeLocal(
  deps: DepsDeLocais,
  id: number,
  dados: { nome?: string; sigla?: string | null; ativo?: boolean },
  perfil: Perfil,
): Promise<TipoDeLocalComUsos> {
  return comTraducao(async () => {
    const antes = await exigirTipo(deps, id);
    if (dados.ativo !== undefined) exigirAdmin(perfil, "inativa ou reativa um tipo de local");
    await deps.locais.atualizarTipo(id, { nome: dados.nome?.trim(), sigla: siglaDoCorpo(dados.sigla), ativo: dados.ativo });
    const depois = await exigirTipo(deps, id);
    await deps.registrar(eventoDeEdicaoDeTipoDeLocal(antes, depois));
    return depois;
  });
}
