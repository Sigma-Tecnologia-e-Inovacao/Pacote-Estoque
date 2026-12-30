import "server-only";

import { abrirArquivoDeItem, guardarArquivoDeItem, infoDoArquivoDeItem, removerArquivoDeItem } from "@/lib/server/arquivos/disco";
import { descartarTemporario, lerInicio } from "@/lib/server/arquivos/midia";
import { registrarEvento } from "@/lib/server/auditoria/registrar";
import type { DepsDeAuth } from "@/lib/server/casos-de-uso/auth";
import type { DepsDeArquivosDeItem } from "@/lib/server/casos-de-uso/arquivos-de-item";
import type { DepsDeCadastros } from "@/lib/server/casos-de-uso/cadastros";
import type { DepsDeCategorias } from "@/lib/server/casos-de-uso/categorias";
import type { DepsDeEnderecosDoItem } from "@/lib/server/casos-de-uso/item-enderecos";
import type { DepsDeItens } from "@/lib/server/casos-de-uso/itens";
import type { DepsDeMovimentacoes } from "@/lib/server/casos-de-uso/movimentacoes";
import type { DepsDeTransferencias } from "@/lib/server/casos-de-uso/transferencias";
import type { DepsDeNotasFiscais } from "@/lib/server/casos-de-uso/notas-fiscais";
import type { DepsDeProjetos } from "@/lib/server/casos-de-uso/projetos";
import type { DepsDeUsuarios } from "@/lib/server/casos-de-uso/usuarios";
import { obterConfig } from "@/lib/server/config";
import { repositorioDeCadastros } from "@/lib/server/repositorios/cadastros";
import { repositorioDeCategorias } from "@/lib/server/repositorios/categorias";
import { repositorioDeItens } from "@/lib/server/repositorios/itens";
import { listarEnderecosDoItem } from "@/lib/server/repositorios/item-enderecos";
import { repositorioDeMovimentacoes } from "@/lib/server/repositorios/movimentacoes";
import { repositorioDeTransferencias } from "@/lib/server/repositorios/transferencias";
import { repositorioDeNotasFiscais } from "@/lib/server/repositorios/notas-fiscais";
import { repositorioDeProjetos } from "@/lib/server/repositorios/projetos";
import { repositorioDeSessoes } from "@/lib/server/repositorios/sessoes";
import { repositorioDeUsuarios } from "@/lib/server/repositorios/usuarios";
import { limitadorDeLogin } from "./limitador";

/** Os casos de uso de auth ligados aos repositórios reais (Oracle). */
export function depsDeAuth(): DepsDeAuth {
  return {
    usuarios: repositorioDeUsuarios,
    sessoes: repositorioDeSessoes,
    limitador: limitadorDeLogin(),
    sessaoHoras: obterConfig().sessaoHoras,
    registrar: registrarEvento,
  };
}

/** Os casos de uso de usuários ligados aos repositórios reais (Oracle). */
export function depsDeUsuarios(): DepsDeUsuarios {
  return { usuarios: repositorioDeUsuarios, sessoes: repositorioDeSessoes, registrar: registrarEvento };
}

/** Os casos de uso dos cadastros simples (fabricante, localização, unidade). */
export function depsDeCadastros(): DepsDeCadastros {
  return { cadastros: repositorioDeCadastros, registrar: registrarEvento };
}

/** Os casos de uso de projetos. */
export function depsDeProjetos(): DepsDeProjetos {
  return { projetos: repositorioDeProjetos, registrar: registrarEvento };
}

/** Os casos de uso de categorias (com slug, uso e equipamentos do catálogo). */
export function depsDeCategorias(): DepsDeCategorias {
  return { categorias: repositorioDeCategorias, registrar: registrarEvento };
}

/** Os casos de uso de itens ligados ao Oracle e ao disco de uploads. */
export function depsDeItens(): DepsDeItens {
  return { itens: repositorioDeItens, registrar: registrarEvento, removerArquivo: removerArquivoDeItem };
}

/** Imagem e manual do item: Oracle, disco de UPLOADS_DIR (raiz) e os limites da configuração. */
export function depsDeArquivosDeItem(): DepsDeArquivosDeItem {
  const { limitesDeArquivo } = obterConfig();
  return {
    itens: repositorioDeItens,
    registrar: registrarEvento,
    armazenamento: {
      lerInicio: (temporario, bytes) => lerInicio(temporario, bytes),
      guardar: (temporario, nome) => guardarArquivoDeItem(temporario, nome),
      descartarTemporario: (temporario) => descartarTemporario(temporario),
      remover: (nome) => removerArquivoDeItem(nome),
      abrir: (nome) => abrirArquivoDeItem(nome),
      info: (nome) => infoDoArquivoDeItem(nome),
    },
    limites: { imagem: limitesDeArquivo.imagem, manual: limitesDeArquivo.manual },
  };
}








/** Movimentações de estoque (a única porta de mudança de saldo). */
/** "Onde está" o item: o Oracle (saldo por endereço). */
export function depsDeEnderecosDoItem(): DepsDeEnderecosDoItem {
  return { itemExiste: repositorioDeMovimentacoes.itemExiste, listarEnderecos: listarEnderecosDoItem };
}

/** Transferência de saldo entre endereços: o Oracle, numa transação. */
export function depsDeTransferencias(): DepsDeTransferencias {
  return { transferencias: repositorioDeTransferencias };
}

export function depsDeMovimentacoes(): DepsDeMovimentacoes {
  return { movimentacoes: repositorioDeMovimentacoes };
}

/** Prévia e importação de NF-e, com os limites e os CNPJs da empresa lidos da configuração em execução. */
export function depsDeNotasFiscais(): DepsDeNotasFiscais {
  const { nfe } = obterConfig();
  return { notas: repositorioDeNotasFiscais, leitura: { limiteKb: nfe.xmlLimiteKb, limiteLinhas: nfe.linhasLimite, cnpjsEmpresa: nfe.cnpjsEmpresa } };
}
