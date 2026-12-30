-- Estoque: codigo do local. Gera END-<numero> quando nao informado e impede a troca (ORA-20101, tratado pela aplicacao).
-- Executar DEPOIS da sequencia SEQ_LOC_CODIGO.
-- Sem OR REPLACE de proposito: se for executado no banco do laboratorio por engano, da erro em vez de trocar o objeto.
CREATE TRIGGER INOVA.TRG_BIU_LOC_CODIGO
BEFORE INSERT OR UPDATE ON INOVA.LAB_EST_LOCALIZACAO
FOR EACH ROW
DECLARE
  --
  v_numero VARCHAR2(20);
  --
BEGIN
  --
  IF INSERTING THEN
    --
    IF :NEW.CODIGO IS NULL THEN
      --
      v_numero := TO_CHAR(INOVA.SEQ_LOC_CODIGO.NEXTVAL);
      :NEW.CODIGO := 'END-' || LPAD(v_numero, GREATEST(LENGTH(v_numero), 4), '0');
      --
    END IF;
    --
  ELSIF :NEW.CODIGO IS NULL OR :NEW.CODIGO <> :OLD.CODIGO THEN
    --
    RAISE_APPLICATION_ERROR(-20101, 'O codigo do endereco nao pode ser alterado.');
    --
  END IF;
  --
END TRG_BIU_LOC_CODIGO;
/
