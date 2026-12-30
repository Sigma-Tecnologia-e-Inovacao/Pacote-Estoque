import { useMemo, useState } from 'react';
import { Button } from 'br-inova-design-system';
import type { ItemResponseDto, NotaFiscalDoItemDto } from '../api/generated';
import { comPlural, formatChave, formatCnpj, formatDate } from '../lib/format';
import { DialogoModal } from './DialogoModal';

interface Props {
  item: ItemResponseDto;
  onFechar: () => void;
}

interface Grupo {
  cnpj: string;
  nome: string;
  notas: NotaFiscalDoItemDto[];
}

/** One block per CNPJ (ascending); inside it, the most recent entry first (the API already sends them that way). */
function agruparPorCnpj(notas: NotaFiscalDoItemDto[]): Grupo[] {
  const porCnpj = new Map<string, Grupo>();
  for (const nota of notas) {
    const grupo = porCnpj.get(nota.emitenteCnpj) ?? {
      cnpj: nota.emitenteCnpj,
      nome: nota.emitenteNome,
      notas: [],
    };
    grupo.notas.push(nota);
    porCnpj.set(nota.emitenteCnpj, grupo);
  }
  return [...porCnpj.values()]
    .sort((a, b) => a.cnpj.localeCompare(b.cnpj))
    .map(grupo => ({
      ...grupo,
      notas: [...grupo.notas].sort(
        (a, b) => b.vinculadaEm.getTime() - a.vinculadaEm.getTime(),
      ),
    }));
}

/**
 * The imported NF-e that gave entry to an item (taken from its history), one block per emitente's CNPJ. The name of the
 * emitente shows when the CNPJ is hovered, focused or clicked (a touch screen has no hover).
 */
export function NotasFiscaisDoItemModal({ item, onFechar }: Props) {
  const grupos = useMemo(() => agruparPorCnpj(item.notasFiscais), [item]);
  const [nomeAberto, setNomeAberto] = useState<string | null>(null);
  const total = item.notasFiscais.length;

  return (
    <DialogoModal titulo={`Notas fiscais de ${item.codigo}`} onFechar={onFechar} larga>
      <div className="app-dialog__body">
        <div className="app-stack-1">
          <span className="app-muted">Notas fiscais do item</span>
          <h3 className="app-h3">
            <span className="app-nfe-modal__codigo">{item.codigo}</span>{' '}
            {item.descricao}
          </h3>
          <span className="app-hint">
            {comPlural(total, 'nota', 'notas')} de{' '}
            {comPlural(grupos.length, 'fornecedor', 'fornecedores')}
          </span>
        </div>

        <div className="app-nfe-modal__grupos">
          {grupos.map(grupo => {
            const aberto = nomeAberto === grupo.cnpj;
            return (
              <section key={grupo.cnpj} className="app-nfe-grupo">
                <div className="app-nfe-grupo__topo">
                  <span className="app-muted">CNPJ</span>
                  <span className="app-nfe-grupo__cnpj">
                    <button
                      type="button"
                      className="app-nfe-grupo__cnpj-btn"
                      aria-expanded={aberto}
                      aria-label={`CNPJ ${formatCnpj(grupo.cnpj)}, fornecedor ${grupo.nome}`}
                      title={grupo.nome}
                      onClick={() => setNomeAberto(aberto ? null : grupo.cnpj)}
                    >
                      {formatCnpj(grupo.cnpj)}
                    </button>
                    {aberto && (
                      <span role="status" className="app-nfe-grupo__nome">
                        {grupo.nome}
                      </span>
                    )}
                  </span>
                  <span className="app-nfe-grupo__contagem">
                    {comPlural(grupo.notas.length, 'nota', 'notas')}
                  </span>
                </div>
                <table className="app-nfe-grupo__tabela">
                  <thead>
                    <tr>
                      <th scope="col">NF-e</th>
                      <th scope="col">Vinculada em</th>
                      <th scope="col">Chave de acesso</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupo.notas.map(nota => (
                      <tr key={nota.id}>
                        <td>
                          <span className="app-strong">{nota.numero}</span>
                          <span className="app-muted"> Série {nota.serie}</span>
                        </td>
                        <td>{formatDate(nota.vinculadaEm)}</td>
                        <td className="app-nfe-grupo__chave">
                          {formatChave(nota.chave)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            );
          })}
        </div>

        <div className="app-actions">
          <Button type="button" onClick={onFechar}>
            Fechar
          </Button>
        </div>
      </div>
    </DialogoModal>
  );
}
