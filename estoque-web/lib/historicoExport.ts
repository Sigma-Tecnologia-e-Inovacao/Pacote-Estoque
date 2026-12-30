import type { MovimentacaoResponseDto } from '../api/generated';
import { TipoMovimentacao } from '../api/generated';
import type { ColunaExport } from './exportar';
import { MOTIVO_LABEL, TIPO_LABEL } from './labels';

/** The columns of the exported history of an item (the same data the history screen shows). */
export const COLUNAS_HISTORICO_EXPORTAR: ColunaExport<MovimentacaoResponseDto>[] =
  [
    { header: 'Data/hora', tipo: 'dataHora', valor: m => m.dataMov },
    { header: 'Tipo', valor: m => TIPO_LABEL[m.tipo] },
    { header: 'Motivo', valor: m => MOTIVO_LABEL[m.motivo] },
    {
      header: 'Quantidade',
      tipo: 'decimal',
      // Entradas add and saídas take away: the sign is part of the number. A transferência only moves
      // the item between addresses: its quantity is shown without sign.
      valor: m =>
        m.tipo === TipoMovimentacao.Saida ? -m.quantidade : m.quantidade,
    },
    { header: 'Volume', tipo: 'decimal', valor: m => m.volume },
    { header: 'Projeto', valor: m => m.projeto?.codigo },
    { header: 'Responsável', valor: m => m.responsavel },
    { header: 'Documento', valor: m => m.documento },
    { header: 'Destino', valor: m => m.destino },
    { header: 'Usuário', valor: m => m.usuario },
    { header: 'Observação', valor: m => m.observacao },
  ];
