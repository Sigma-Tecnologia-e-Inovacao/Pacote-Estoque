-- Estoque: o log de atividades nao se altera nem se apaga.
-- Sem OR REPLACE de proposito: se for executado no banco do laboratorio por engano, da erro em vez de trocar o objeto.
CREATE TRIGGER INOVA.TRG_BUD_AUD_TRANSACAO
BEFORE UPDATE OR DELETE ON INOVA.LAB_EST_AUDITORIA
FOR EACH ROW
BEGIN
  --
  RAISE_APPLICATION_ERROR(-20003, 'O log de atividades nao pode ser alterado nem excluido.');
  --
END TRG_BUD_AUD_TRANSACAO;
/
