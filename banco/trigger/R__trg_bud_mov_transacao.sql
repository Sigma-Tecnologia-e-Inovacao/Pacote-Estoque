-- Estoque: a movimentacao nao se altera nem se apaga. Excecao: exclusao do item liberada por PCK_ESTOQUE_CTX.
-- Executar DEPOIS do pacote PCK_ESTOQUE_CTX.
-- Sem OR REPLACE de proposito: se for executado no banco do laboratorio por engano, da erro em vez de trocar o objeto.
CREATE TRIGGER INOVA.TRG_BUD_MOV_TRANSACAO
BEFORE UPDATE OR DELETE ON INOVA.LAB_EST_MOVIMENTACAO
FOR EACH ROW
BEGIN
  --
  IF UPDATING THEN
    --
    RAISE_APPLICATION_ERROR(-20001, 'Movimentacao e imutavel: use uma nova movimentacao com motivo AJUSTE.');
    --
  ELSIF INOVA.PCK_ESTOQUE_CTX.FCT_EXCLUSAO_LIBERADA(:OLD.ITEM_ID) = 0 THEN
    --
    RAISE_APPLICATION_ERROR(-20002, 'Movimentacao nao pode ser excluida: exclua o item pela aplicacao.');
    --
  END IF;
  --
END TRG_BUD_MOV_TRANSACAO;
/
