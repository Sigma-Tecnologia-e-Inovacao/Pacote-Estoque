import { AsyncLocalStorage } from "node:async_hooks";
import type { UsuarioLogado } from "@/lib/server/dominio/perfil";

/**
 * O usuário que está fazendo a requisição, disponível a todo caso de uso sem passá-lo por cada
 * assinatura (porte de `AtorDaRequisicao` da develop). A rota autenticada (`rota()`) preenche para
 * toda a duração do tratamento; fora de uma requisição ele fica vazio. É dele que saem o autor do
 * registro do log de atividades e, na etapa 1.4, o CLIENT_IDENTIFIER que a auditoria do banco lê.
 */
const armazenamento = new AsyncLocalStorage<UsuarioLogado>();

export const AtorDaRequisicao = {
  executarComo<T>(usuario: UsuarioLogado, acao: () => T): T {
    return armazenamento.run(usuario, acao);
  },
  atual(): UsuarioLogado | undefined {
    return armazenamento.getStore();
  },
};
