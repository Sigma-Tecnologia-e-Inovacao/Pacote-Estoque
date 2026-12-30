import type { ColunaExport } from './exportar';
import { TEXTO_DA_SITUACAO } from './report';
import type { LinhaSituacao } from './report';

/** The file of "Exportar relatório": every product, with its situation. */
export const COLUNAS_DO_ESTOQUE_EXPORTADAS: ColunaExport<LinhaSituacao>[] = [
  { header: 'Código', valor: linha => linha.codigo },
  { header: 'Descrição', valor: linha => linha.descricao },
  { header: 'Saldo', tipo: 'decimal', valor: linha => linha.saldo },
  { header: 'Unidade', valor: linha => linha.unidade },
  { header: 'Estoque mínimo', tipo: 'decimal', valor: linha => linha.minimo },
  { header: 'Situação', valor: linha => TEXTO_DA_SITUACAO[linha.situacao] },
];
