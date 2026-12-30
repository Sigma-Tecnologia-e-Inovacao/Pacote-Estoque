import { nomeValido } from "./cadastro";

/**
 * Domínio dos locais de estoque (endereçamento em árvore): funções puras, sem banco. Quem chama
 * (repositório/caso de uso) lê os dados, monta a entrada de cada `avaliar*` e grava só quando a
 * função devolve `null`. Mesmo contrato de `avaliarMovimentacao`: a PRIMEIRA violação, ou `null`.
 */

export const NOME_MAX_LOCAL = 120;
const ROTULO = "Localização";

/** Locais criados pelo sistema: códigos fixos, não renomeiam, não movem, não inativam. */
export const CODIGOS_DE_SISTEMA = ["RECEB", "SEM-END"] as const;

export interface Local {
  id: number;
  codigo: string;
  nome: string;
  paiId: number | null;
  ativo: boolean;
  sistema: boolean;
  localTipoId: number | null;
  descricao: string | null;
}

/** Tipo de local (cadastro do usuário); a sigla alimenta a sugestão de código. */
export interface TipoDeLocal {
  id: number;
  nome: string;
  sigla: string | null;
  ativo: boolean;
}

export type ViolacaoLocal =
  | { codigo: "NOME_INVALIDO" }
  | { codigo: "CODIGO_INVALIDO" }
  | { codigo: "CODIGO_RESERVADO" }
  | { codigo: "PAI_INEXISTENTE" }
  | { codigo: "PAI_INATIVO" }
  | { codigo: "PAI_DE_SISTEMA" }
  | { codigo: "PAI_COM_SALDO" }
  | { codigo: "NOME_DUPLICADO_NO_PAI" }
  | { codigo: "LOCAL_DE_SISTEMA" }
  | { codigo: "SEM_MUDANCA" }
  | { codigo: "PAI_E_O_PROPRIO" }
  | { codigo: "PAI_E_DESCENDENTE" }
  | { codigo: "JA_INATIVO" }
  | { codigo: "JA_ATIVO" }
  | { codigo: "TEM_FILHOS_ATIVOS" }
  | { codigo: "TEM_SALDO" };

// ---------- código e sigla ----------

/**
 * "END" é reservada: o gatilho do banco gera os códigos `END-<número>` quando não há sigla. Por isso
 * nenhum tipo usa essa sigla e o usuário não digita um código nesse formato (ver `avaliarCriacao`).
 */
export const SIGLA_RESERVADA = "END";
export const PREFIXO_RESERVADO_REGEX = /^END-[0-9]+$/;

const FORMATO_CODIGO = /^[A-Z0-9][A-Z0-9-]{1,19}$/;
const FORMATO_SIGLA = /^[A-Z]{2,4}$/;

/** O código é único e imutável; antes de validar e gravar, vai sempre sem espaços e em maiúsculas. */
export const normalizarCodigo = (codigo: string): string => (codigo ?? "").trim().toUpperCase();

/** Confere o formato EXATO recebido (não normaliza); use `validarCodigo` para a entrada do usuário. */
export const codigoValido = (codigo: string): boolean => FORMATO_CODIGO.test(codigo ?? "");

/** Normaliza e confere: "lab-01" é aceito (vira LAB-01), "a" e "a_b" não. */
export function validarCodigo(codigo: string): ViolacaoLocal | null {
  return codigoValido(normalizarCodigo(codigo)) ? null : { codigo: "CODIGO_INVALIDO" };
}

export const normalizarSigla = (sigla: string): string => (sigla ?? "").trim().toUpperCase();

/** Sem sigla (null) vale; com sigla, 2 a 4 letras A-Z depois de normalizar. */
export const siglaValida = (sigla: string | null): boolean =>
  sigla === null || (FORMATO_SIGLA.test(normalizarSigla(sigla)) && normalizarSigla(sigla) !== SIGLA_RESERVADA);

/**
 * `<SIGLA>-0001`, ou `END-0001` quando não há sigla (ou ela é inválida). O número leva zeros à
 * esquerda até 4 dígitos e, acima disso, segue inteiro, sem cortar. Lança erro quando o número da
 * sequência não é inteiro seguro >= 1, ou quando o código final não cabe no formato (por exemplo,
 * número enorme que passa de 20 caracteres): é melhor falhar do que sugerir um código que o cadastro recusaria.
 */
export function sugerirCodigo(sigla: string | null, numero: number): string {
  if (!Number.isSafeInteger(numero) || numero < 1) throw new Error(`${ROTULO}: número da sequência inválido.`);
  const s = sigla === null ? null : normalizarSigla(sigla);
  const prefixo = s !== null && FORMATO_SIGLA.test(s) ? s : SIGLA_RESERVADA;
  const codigo = `${prefixo}-${String(numero).padStart(4, "0")}`;
  if (!codigoValido(codigo)) throw new Error(`${ROTULO}: o código sugerido "${codigo}" não cabe no formato.`);
  return codigo;
}

// ---------- nome ----------

/** Chave de comparação do nome: sem espaços nas pontas e sem diferença de caixa. */
export const chaveDoNome = (nome: string): string => (nome ?? "").normalize("NFC").trim().toLowerCase();

/**
 * `nomeValido` do cadastro lança erro; aqui vira violação. Vazio, acima de 120 ou com '>' é inválido: o '>' separa os
 * níveis do caminho ("Estante > Gaveta") e, dentro de um nome, quebraria a leitura do caminho no banco (ORA-30004).
 */
function nomeOk(nome: string): boolean {
  try {
    return nomeValido(nome, ROTULO).length <= NOME_MAX_LOCAL && !nome.includes(">");
  } catch {
    return false;
  }
}

/** Há, entre os irmãos ATIVOS (inativo libera o nome), outro local com o mesmo nome? */
function nomeColide(nome: string, irmaosAtivos: Local[], ignorarId?: number): boolean {
  const chave = chaveDoNome(nome);
  return irmaosAtivos.some((i) => i.ativo && i.id !== ignorarId && chaveDoNome(i.nome) === chave);
}

// ---------- saldo ----------

/**
 * Só a folha recebe saldo: local ativo e sem filhos ativos. RECEB e SEM-END são folhas (podem
 * receber), mas nunca recebem filhos (ver `PAI_DE_SISTEMA`).
 */
export const podeReceberSaldo = (l: { ativo: boolean; temFilhosAtivos: boolean }): boolean => l.ativo && !l.temFilhosAtivos;

// ---------- utilitários sobre a lista plana ----------

/**
 * Ids de todos os descendentes (qualquer profundidade), sem repetir e sem o próprio. Inclui inativos
 * (é estrutura, não regra). O conjunto de visitados impede loop infinito com ciclo em dado quebrado.
 */
export function descendentesDe(locais: Local[], id: number): number[] {
  const filhosPorPai = new Map<number, number[]>();
  for (const l of locais) {
    if (l.paiId === null) continue;
    const lista = filhosPorPai.get(l.paiId);
    if (lista) lista.push(l.id);
    else filhosPorPai.set(l.paiId, [l.id]);
  }
  const visitados = new Set<number>([id]);
  const resultado: number[] = [];
  const fila = [id];
  while (fila.length > 0) {
    const atual = fila.shift()!;
    for (const filho of filhosPorPai.get(atual) ?? []) {
      if (visitados.has(filho)) continue;
      visitados.add(filho);
      resultado.push(filho);
      fila.push(filho);
    }
  }
  return resultado;
}

/** Os locais da raiz até o local (inclusive). Id inexistente: []. Pai ausente ou ciclo: para ali. */
export function caminhoDe(locais: Local[], id: number): Local[] {
  const porId = new Map(locais.map((l) => [l.id, l]));
  const caminho: Local[] = [];
  const visitados = new Set<number>();
  let atual = porId.get(id);
  while (atual && !visitados.has(atual.id)) {
    visitados.add(atual.id);
    caminho.push(atual);
    atual = atual.paiId === null ? undefined : porId.get(atual.paiId);
  }
  return caminho.reverse();
}

/** Ex.: "Laboratório > Coluna 1 > Prateleira 3". */
export const textoDoCaminho = (locais: Local[], id: number, separador = " > "): string =>
  caminhoDe(locais, id)
    .map((l) => l.nome)
    .join(separador);

/** Algum local, subindo pelos pais, volta a um já visitado? Cada subida é limitada pelos visitados. */
export function temCiclo(locais: Local[]): boolean {
  const porId = new Map(locais.map((l) => [l.id, l]));
  for (const inicio of locais) {
    const visitados = new Set<number>();
    let atual: Local | undefined = inicio;
    while (atual) {
      if (visitados.has(atual.id)) return true;
      visitados.add(atual.id);
      atual = atual.paiId === null ? undefined : porId.get(atual.paiId);
    }
  }
  return false;
}

/** Filhos diretos e ATIVOS do local. */
export const filhosAtivosDe = (locais: Local[], id: number): Local[] => locais.filter((l) => l.paiId === id && l.ativo && l.id !== id);

// ---------- regras ----------

/** Confere o destino de um filho (criação ou movimento); `null` quando serve de pai. */
function violacaoDoPai(paiId: number, pai: Local | null, paiTemSaldo: boolean): ViolacaoLocal | null {
  // Um pai que não é o do id pedido é dado incoerente de quem chama: trata como não encontrado.
  if (!pai || pai.id !== paiId) return { codigo: "PAI_INEXISTENTE" };
  if (!pai.ativo) return { codigo: "PAI_INATIVO" };
  if (pai.sistema) return { codigo: "PAI_DE_SISTEMA" };
  // Quem já tem saldo deixaria de ser folha: o saldo precisa ser transferido antes.
  if (paiTemSaldo) return { codigo: "PAI_COM_SALDO" };
  return null;
}

export interface PedidoDeCriacao {
  /** null = criar na raiz. Informado e sem `pai` = o pai não foi encontrado. */
  paiId: number | null;
  pai: Local | null;
  /** Locais ATIVOS que já estão no destino (filhos do pai, ou as raízes). */
  irmaosAtivos: Local[];
  nome: string;
  /** Opcional (o código também pode ser gerado por `sugerirCodigo`); se vier, é validado. */
  codigo?: string;
  paiTemSaldo: boolean;
}

/**
 * Criar um local. Ordem da primeira violação:
 * 1. NOME_INVALIDO, 2. CODIGO_INVALIDO e 3. CODIGO_RESERVADO (se informado), 4. PAI_INEXISTENTE,
 * 5. PAI_INATIVO, 6. PAI_DE_SISTEMA, 7. PAI_COM_SALDO, 8. NOME_DUPLICADO_NO_PAI.
 * Na raiz só valem 1, 2, 3 e 8. Entrada malformada primeiro, depois o destino, por fim a colisão.
 */
export function avaliarCriacao(p: PedidoDeCriacao): ViolacaoLocal | null {
  if (!nomeOk(p.nome)) return { codigo: "NOME_INVALIDO" };
  if (p.codigo !== undefined) {
    const v = validarCodigo(p.codigo);
    if (v) return v;
    // Digitado END-<número> é proibido (prefixo do gatilho); já gravado continua válido em `codigoValido`.
    if (PREFIXO_RESERVADO_REGEX.test(normalizarCodigo(p.codigo))) return { codigo: "CODIGO_RESERVADO" };
  }
  if (p.paiId !== null) {
    const v = violacaoDoPai(p.paiId, p.pai, p.paiTemSaldo);
    if (v) return v;
  }
  if (nomeColide(p.nome, p.irmaosAtivos)) return { codigo: "NOME_DUPLICADO_NO_PAI" };
  return null;
}

export interface PedidoDeRenomeacao {
  local: Local;
  nome: string;
  /** Locais ATIVOS do mesmo pai; o próprio local pode estar na lista (é ignorado). */
  irmaosAtivos: Local[];
}

/** Renomear. Ordem: LOCAL_DE_SISTEMA, NOME_INVALIDO, NOME_DUPLICADO_NO_PAI. */
export function avaliarRenomeacao(p: PedidoDeRenomeacao): ViolacaoLocal | null {
  if (p.local.sistema) return { codigo: "LOCAL_DE_SISTEMA" };
  if (!nomeOk(p.nome)) return { codigo: "NOME_INVALIDO" };
  // Local inativo não ocupa nome: a colisão, se houver, é conferida de novo na reativação.
  if (p.local.ativo && nomeColide(p.nome, p.irmaosAtivos, p.local.id)) return { codigo: "NOME_DUPLICADO_NO_PAI" };
  return null;
}

export interface PedidoDeMovimento {
  local: Local;
  /** null = virar raiz. */
  novoPaiId: number | null;
  novoPai: Local | null;
  /** `descendentesDe(locais, local.id)`: o novo pai não pode estar aí (ciclo). */
  descendentesIds: number[];
  /** Locais ATIVOS do destino (filhos do novo pai, ou as raízes). */
  irmaosAtivosDoDestino: Local[];
  novoPaiTemSaldo: boolean;
}

/**
 * Mover (trocar o pai). Ordem: LOCAL_DE_SISTEMA, SEM_MUDANCA, PAI_E_O_PROPRIO, PAI_E_DESCENDENTE,
 * PAI_INEXISTENTE, PAI_INATIVO, PAI_DE_SISTEMA, PAI_COM_SALDO, NOME_DUPLICADO_NO_PAI.
 * O que torna o pedido sem sentido (ou impossível, como o ciclo) vem antes do que depende do estado do destino.
 */
export function avaliarMovimento(p: PedidoDeMovimento): ViolacaoLocal | null {
  if (p.local.sistema) return { codigo: "LOCAL_DE_SISTEMA" };
  if (p.novoPaiId === p.local.paiId) return { codigo: "SEM_MUDANCA" };
  if (p.novoPaiId === p.local.id) return { codigo: "PAI_E_O_PROPRIO" };
  if (p.novoPaiId !== null && p.descendentesIds.includes(p.novoPaiId)) return { codigo: "PAI_E_DESCENDENTE" };
  if (p.novoPaiId !== null) {
    const v = violacaoDoPai(p.novoPaiId, p.novoPai, p.novoPaiTemSaldo);
    if (v) return v;
  }
  // Local inativo não ocupa nome: a reativação confere de novo.
  if (p.local.ativo && nomeColide(p.local.nome, p.irmaosAtivosDoDestino, p.local.id)) return { codigo: "NOME_DUPLICADO_NO_PAI" };
  return null;
}

export interface PedidoDeInativacao {
  local: Local;
  temFilhosAtivos: boolean;
  temSaldo: boolean;
}

/** Inativar. Ordem: LOCAL_DE_SISTEMA, JA_INATIVO, TEM_FILHOS_ATIVOS, TEM_SALDO. */
export function avaliarInativacao(p: PedidoDeInativacao): ViolacaoLocal | null {
  if (p.local.sistema) return { codigo: "LOCAL_DE_SISTEMA" };
  if (!p.local.ativo) return { codigo: "JA_INATIVO" };
  if (p.temFilhosAtivos) return { codigo: "TEM_FILHOS_ATIVOS" };
  if (p.temSaldo) return { codigo: "TEM_SALDO" };
  return null;
}

export interface PedidoDeReativacao {
  local: Local;
  /** O pai atual do local; null para raiz. Com `paiId` e sem `pai`, o pai sumiu. */
  pai: Local | null;
  /** Locais ATIVOS do mesmo pai (o próprio é ignorado). */
  irmaosAtivos: Local[];
  /**
   * O pai tem saldo? Enquanto o filho estava inativo o pai virou folha e pode ter recebido itens;
   * reativar o filho deixaria o pai com saldo E filho ativo. Ignorado na raiz.
   */
  paiTemSaldo: boolean;
}

/**
 * Reativar. Ordem: LOCAL_DE_SISTEMA (sistema nunca é inativado, então nem reativa), JA_ATIVO,
 * PAI_INEXISTENTE (só quando o local tem pai e ele não veio), PAI_INATIVO, PAI_COM_SALDO,
 * NOME_DUPLICADO_NO_PAI (enquanto inativo outro pegou o nome).
 */
export function avaliarReativacao(p: PedidoDeReativacao): ViolacaoLocal | null {
  if (p.local.sistema) return { codigo: "LOCAL_DE_SISTEMA" };
  if (p.local.ativo) return { codigo: "JA_ATIVO" };
  if (p.local.paiId !== null) {
    if (!p.pai) return { codigo: "PAI_INEXISTENTE" };
    if (!p.pai.ativo) return { codigo: "PAI_INATIVO" };
    if (p.paiTemSaldo) return { codigo: "PAI_COM_SALDO" };
  }
  if (nomeColide(p.local.nome, p.irmaosAtivos, p.local.id)) return { codigo: "NOME_DUPLICADO_NO_PAI" };
  return null;
}
