-- Estoque: pacote PCK_ESTOQUE_CTX (corpo)
-- Executar DEPOIS de R__pck_estoque_ctx_spc.sql.
-- A liberacao guarda o id da transacao: com commit ou rollback ela deixa de valer, mesmo com a conexao no pool.
-- Sem OR REPLACE de proposito: se for executado no banco do laboratorio por engano, da erro em vez de trocar o objeto.
CREATE PACKAGE BODY INOVA.PCK_ESTOQUE_CTX IS
  --
  g_item_id   NUMBER;
  g_transacao VARCHAR2(100);
  --
  PROCEDURE PRC_DEFINIR_EXCLUSAO_DE_ITEM (p_item_id IN NUMBER) IS
  BEGIN
    --
    g_item_id   := p_item_id;
    g_transacao := DBMS_TRANSACTION.LOCAL_TRANSACTION_ID(TRUE);
    --
  END PRC_DEFINIR_EXCLUSAO_DE_ITEM;
  --
  FUNCTION FCT_EXCLUSAO_LIBERADA (p_item_id IN NUMBER) RETURN NUMBER IS
  BEGIN
    --
    IF g_item_id = p_item_id AND g_transacao = DBMS_TRANSACTION.LOCAL_TRANSACTION_ID THEN
      RETURN 1;
    END IF;
    --
    RETURN 0;
    --
  END FCT_EXCLUSAO_LIBERADA;
  --
END PCK_ESTOQUE_CTX;
/
