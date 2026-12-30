-- Estoque: corta o RESUMO do log em 4000 bytes. Acima disso a busca da tela de log daria ORA-22835.
-- Na edicao de registros, o conteudo inteiro fica em DETALHES.
-- Sem OR REPLACE de proposito: se for executado no banco do laboratorio por engano, da erro em vez de trocar o objeto.
CREATE TRIGGER INOVA.TRG_BI_AUD_RESUMO
BEFORE INSERT ON INOVA.LAB_EST_AUDITORIA
FOR EACH ROW
DECLARE
  --
  v_resumo VARCHAR2(32767);
  --
BEGIN
  --
  IF :NEW.RESUMO IS NOT NULL THEN
    --
    v_resumo := DBMS_LOB.SUBSTR(:NEW.RESUMO, 4000, 1);
    --
    IF LENGTHB(v_resumo) > 4000 OR DBMS_LOB.GETLENGTH(:NEW.RESUMO) > 4000 THEN
      --
      :NEW.RESUMO := RTRIM(SUBSTRB(v_resumo, 1, 3990)) || '...';
      --
    END IF;
    --
  END IF;
  --
END TRG_BI_AUD_RESUMO;
/
