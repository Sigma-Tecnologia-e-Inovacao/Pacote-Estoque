-- Estoque: pacote PCK_ESTOQUE_CTX (especificacao)
-- Libera a exclusao das movimentacoes de UM item, so na transacao atual (exclusao do item com o historico).
-- Sem OR REPLACE de proposito: se for executado no banco do laboratorio por engano, da erro em vez de trocar o objeto.
CREATE PACKAGE INOVA.PCK_ESTOQUE_CTX IS
  --
  /* chamada pela aplicacao antes de apagar as movimentacoes do item */
  PROCEDURE PRC_DEFINIR_EXCLUSAO_DE_ITEM (p_item_id IN NUMBER);
  --
  /* usada por TRG_BUD_MOV_TRANSACAO: 1 = liberada para este item nesta transacao; 0 = nao */
  FUNCTION FCT_EXCLUSAO_LIBERADA (p_item_id IN NUMBER) RETURN NUMBER;
  --
END PCK_ESTOQUE_CTX;
/
