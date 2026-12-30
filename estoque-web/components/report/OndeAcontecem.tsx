import { EmptyState, InlineBanner, Segmented } from 'br-inova-design-system';
import { formatNumber } from '../../lib/format';
import type { GrupoGrafico } from '../../lib/report';
import { InfoTip } from '../InfoTip';

export type Quebra = 'LOCALIZACAO' | 'PROJETO';

const OPCOES = [
  { value: 'LOCALIZACAO', label: 'Localização' },
  { value: 'PROJETO', label: 'Projeto' },
];

interface Props {
  quebra: Quebra;
  onQuebra: (quebra: Quebra) => void;
  grupos: GrupoGrafico[];
  /** Entradas (in the unit on screen) with no projeto or localização. */
  semGrupo: { sem: number; total: number };
  unidade?: string;
}

/**
 * "Onde acontecem": where the entradas and saídas of the period happen, by
 * localização or by projeto. One row per group with two bars (entradas and
 * saídas, same scale); the amber notice says how much of the entradas has no
 * localização/projeto, so the reader knows how much to trust the board.
 */
export function OndeAcontecem({
  quebra,
  onQuebra,
  grupos,
  semGrupo,
  unidade,
}: Props) {
  const porLocalizacao = quebra === 'LOCALIZACAO';
  const maior = grupos.reduce(
    (acc, grupo) => Math.max(acc, grupo.entradas, grupo.saidas),
    0,
  );
  const largura = (valor: number) =>
    maior > 0 ? `${Math.min((valor / maior) * 100, 100)}%` : '0%';
  const percentual =
    semGrupo.total > 0 ? Math.round((semGrupo.sem / semGrupo.total) * 100) : 0;
  const sufixo = unidade ? ` ${unidade}` : '';

  return (
    <div className="rel-bloco rel-onde">
      <div className="rel-bloco__cab">
        <h3 className="rel-h3">
          Onde acontecem
          <InfoTip
            rotulo="Sobre o quadro Onde acontecem"
            texto={`Entradas e saídas do período, por ${porLocalizacao ? 'localização' : 'projeto'}${unidade ? `, em ${unidade}` : ''}. Quantidades só se somam dentro da mesma unidade.`}
          />
        </h3>
        <Segmented
          ariaLabel="Agrupar por"
          options={OPCOES}
          value={quebra}
          onChange={valor => onQuebra(valor as Quebra)}
        />
      </div>

      {grupos.length === 0 ? (
        <EmptyState
          title="Sem dados neste agrupamento"
          description={`Nenhuma movimentação${unidade ? ` em ${unidade}` : ''} no período.`}
        />
      ) : (
        <ul
          className="rel-onde__lista"
          aria-label="Entradas e saídas por grupo"
        >
          {grupos.map(grupo => (
            <li key={grupo.chave ?? '__sem__'} className="rel-onde__item">
              <div className="rel-onde__linha">
                <span className="rel-onde__rotulo" title={grupo.rotulo}>
                  {grupo.rotulo}
                </span>
                <span className="rel-onde__valores">
                  {formatNumber(grupo.entradas)} entradas ·{' '}
                  {formatNumber(grupo.saidas)} saídas
                </span>
              </div>
              <div className="rel-trilho" aria-hidden="true">
                <div
                  className="rel-trilho__valor rel-trilho__valor--entrada"
                  style={{ width: largura(grupo.entradas) }}
                />
              </div>
              <div className="rel-trilho" aria-hidden="true">
                <div
                  className="rel-trilho__valor rel-trilho__valor--saida"
                  style={{ width: largura(grupo.saidas) }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {semGrupo.sem > 0 && (
        <InlineBanner tone="warning">
          {percentual}% das entradas ({formatNumber(semGrupo.sem)} de{' '}
          {formatNumber(semGrupo.total)}
          {sufixo}) estão sem {porLocalizacao ? 'localização' : 'projeto'}.{' '}
          {porLocalizacao
            ? 'Preencher a localização na entrada deixa este quadro útil.'
            : 'Informar o projeto na entrada deixa este quadro útil.'}
        </InlineBanner>
      )}
    </div>
  );
}
