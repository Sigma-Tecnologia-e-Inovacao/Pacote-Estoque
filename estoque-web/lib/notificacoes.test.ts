import { describe, expect, it } from 'vitest';
import { makeItem } from '../test/fixtures';
import {
  ehNaoLida,
  esquecerResolvidas,
  marcarComoLidas,
  paraNotificacao,
  paraNotificacoes,
} from './notificacoes';

const abaixo = makeItem({ id: 1, quantidade: 1, estoqueMinimo: 2 });
const semEstoque = makeItem({ id: 1, quantidade: 0, estoqueMinimo: 2 });

describe('notificações: identidade', () => {
  it('the id is "<itemId>:<tipo>"', () => {
    expect(paraNotificacao(abaixo).id).toBe('1:ABAIXO_MINIMO');
    expect(paraNotificacao(semEstoque).id).toBe('1:SEM_ESTOQUE');
  });

  it('a read "Abaixo do mínimo" does not make the same item without stock read', () => {
    const antes = paraNotificacao(abaixo);
    const depois = paraNotificacao(semEstoque);
    const lidas = new Set([antes.id]);

    expect(ehNaoLida(antes, lidas)).toBe(false);
    expect(ehNaoLida(depois, lidas)).toBe(true);
  });

  it('keeps one notification per item (the current state)', () => {
    const lista = paraNotificacoes([semEstoque]);
    expect(lista).toHaveLength(1);
    expect(lista[0].tipo).toBe('SEM_ESTOQUE');
  });
});

describe('notificações: marcas de leitura', () => {
  it('forgets the marks of states that no longer exist, so a new alert comes back unread', () => {
    marcarComoLidas(['1:ABAIXO_MINIMO', '2:SEM_ESTOQUE']);
    // 1 moved on to "sem estoque"; 2 is still in alert.
    esquecerResolvidas(['1:SEM_ESTOQUE', '2:SEM_ESTOQUE']);

    const stored = JSON.parse(
      window.localStorage.getItem('estoque.notificacoes.lidas') ?? '[]',
    );
    expect(stored).toEqual(['2:SEM_ESTOQUE']);
  });
});
