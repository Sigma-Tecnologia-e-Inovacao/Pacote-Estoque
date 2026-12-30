-- Estoque: auditoria de LAB_EST_ITEM_COD_FORNEC (quem e quando incluiu e alterou)
-- Usuario: APEX, se houver; senao o login que a aplicacao poe em CLIENT_IDENTIFIER; senao o usuario do banco.
-- Sem OR REPLACE de proposito: se for executado no banco do laboratorio por engano, da erro em vez de trocar o objeto.
CREATE TRIGGER INOVA.TRG_BIU_ICF_TRANSACAO
BEFORE INSERT OR UPDATE ON INOVA.LAB_EST_ITEM_COD_FORNEC
FOR EACH ROW
DECLARE
  --
  v_usuario VARCHAR2(30 CHAR);
  --
BEGIN
  --
  v_usuario := SUBSTR(COALESCE(SYS_CONTEXT('APEX$SESSION', 'APP_USER'), SYS_CONTEXT('USERENV', 'CLIENT_IDENTIFIER'), USER), 1, 30);
  --
  IF INSERTING THEN
    --
    :NEW.USUARIO_INCLUSAO  := v_usuario;
    :NEW.DTHR_INCLUSAO     := SYSDATE;
    :NEW.USUARIO_ALTERACAO := NULL;
    :NEW.DTHR_ALTERACAO    := NULL;
    --
  ELSE
    --
    :NEW.USUARIO_INCLUSAO  := :OLD.USUARIO_INCLUSAO;
    :NEW.DTHR_INCLUSAO     := :OLD.DTHR_INCLUSAO;
    :NEW.USUARIO_ALTERACAO := v_usuario;
    :NEW.DTHR_ALTERACAO    := SYSDATE;
    --
  END IF;
  --
END TRG_BIU_ICF_TRANSACAO;
/
