-- Estoque: movimentacao sem local recebe o local de sistema SEM-END. A transferencia nunca assume local sozinha.
-- Depende do local SEM-END (pasta dml).
-- Sem OR REPLACE de proposito: se for executado no banco do laboratorio por engano, da erro em vez de trocar o objeto.
CREATE TRIGGER INOVA.TRG_BI_MOV_ENDERECO
BEFORE INSERT ON INOVA.LAB_EST_MOVIMENTACAO
FOR EACH ROW
WHEN (NEW.LOCALIZACAO_ID IS NULL AND NEW.TIPO <> 'TRANSFERENCIA')
BEGIN
  --
  SELECT LOC.LOCALIZACAO_ID
    INTO :NEW.LOCALIZACAO_ID
    FROM INOVA.LAB_EST_LOCALIZACAO LOC
   WHERE LOC.CODIGO = 'SEM-END';
  --
EXCEPTION
  --
  WHEN NO_DATA_FOUND THEN
    --
    RAISE_APPLICATION_ERROR(-20004, 'O local de sistema SEM-END nao existe.');
    --
END TRG_BI_MOV_ENDERECO;
/
