-- Estoque: sequencia do codigo dos locais (END-0001, EST-0002...). Usada pela aplicacao e por TRG_BIU_LOC_CODIGO.
CREATE SEQUENCE INOVA.SEQ_LOC_CODIGO
  MINVALUE 1
  START WITH 1
  INCREMENT BY 1
  NOCACHE;
