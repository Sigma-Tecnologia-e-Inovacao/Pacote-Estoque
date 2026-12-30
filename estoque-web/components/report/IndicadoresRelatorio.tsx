import type { ReactNode } from 'react';
import { Card } from 'br-inova-design-system';
import { formatNumber, formatQuantity } from '../../lib/format';
import type { ResumoDoEstoque } from '../../lib/report';
import { AppIcon } from '../AppIcon';
import type { AppIconName } from '../AppIcon';

type Tom = 'info' | 'success' | 'danger' | 'indigo';

interface IndicadorProps {
  icone: AppIconName;
  tom: Tom;
  rotulo: string;
  valor: string;
  /** Colors the number (a warning that is not only color: the text says it too). */
  destaque?: 'success' | 'danger';
  detalhe: ReactNode;
}

function Indicador({
  icone,
  tom,
  rotulo,
  valor,
  destaque,
  detalhe,
}: IndicadorProps) {
  return (
    <Card padding="none" className="rel-kpi" aria-label={`${rotulo}: ${valor}`}>
      <div className="rel-kpi__rotulo">
        <span className={`rel-kpi__icone rel-kpi__icone--${tom}`}>
          <AppIcon name={icone} size={18} />
        </span>
        <span>{rotulo}</span>
      </div>
      <p
        className={`rel-kpi__valor${destaque ? ` rel-kpi__valor--${destaque}` : ''}`}
      >
        {valor}
      </p>
      <p
        className={`rel-kpi__detalhe${destaque === 'success' ? ' rel-kpi__detalhe--success' : ''}`}
      >
        {detalhe}
      </p>
    </Card>
  );
}

/** What the "Saldo de movimentações" indicator shows (one unit at a time: units are never added). */
export interface SaldoDasMovimentacoes {
  unidade?: string;
  entradas: number;
  saidas: number;
  /** "12 meses", "todo o período". */
  periodo: string;
  carregando: boolean;
}

interface Props {
  estoque: ResumoDoEstoque | null;
  saldo: SaldoDasMovimentacoes;
}

const SEM_DADO = '—';

/** The strip of four equal indicator cards at the top of the report. */
export function IndicadoresRelatorio({ estoque, saldo }: Props) {
  const unidades = estoque?.porUnidade ?? [];
  const diferenca = Math.round((saldo.entradas - saldo.saidas) * 1000) / 1000;
  const temSaldo = !!saldo.unidade;

  return (
    <section className="rel-kpis" aria-label="Indicadores do relatório">
      <Indicador
        icone="cube"
        tom="info"
        rotulo="Produtos em estoque"
        valor={estoque ? formatNumber(estoque.total) : SEM_DADO}
        detalhe={
          unidades.length === 0
            ? 'Nenhum produto cadastrado'
            : unidades
                .map(
                  grupo =>
                    `${formatNumber(grupo.produtos)} em ${grupo.unidade}`,
                )
                .join(' · ')
        }
      />
      <Indicador
        icone="check-circle"
        tom="success"
        rotulo="Abaixo do mínimo"
        valor={estoque ? formatNumber(estoque.abaixo) : SEM_DADO}
        destaque={estoque?.abaixo === 0 ? 'success' : undefined}
        detalhe={
          estoque && estoque.abaixo === 0
            ? 'Tudo certo, nenhum alerta ativo'
            : 'Geram alerta e notificação'
        }
      />
      <Indicador
        icone="x-circle"
        tom="danger"
        rotulo="Zerados"
        valor={estoque ? formatNumber(estoque.zerados) : SEM_DADO}
        destaque={estoque && estoque.zerados > 0 ? 'danger' : undefined}
        detalhe="Reponha ou baixe o cadastro"
      />
      <Indicador
        icone="scale"
        tom="indigo"
        rotulo="Saldo de movimentações"
        valor={
          saldo.carregando
            ? SEM_DADO
            : temSaldo
              ? `${diferenca > 0 ? '+' : ''}${formatQuantity(diferenca, saldo.unidade as string)}`
              : '0'
        }
        detalhe={
          saldo.carregando
            ? 'Carregando…'
            : temSaldo
              ? `${formatNumber(saldo.entradas)} entradas · ${formatNumber(saldo.saidas)} saídas (${saldo.periodo})`
              : `Sem movimentações (${saldo.periodo})`
        }
      />
    </section>
  );
}
