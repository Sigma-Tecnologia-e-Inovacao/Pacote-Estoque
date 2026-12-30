import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, InlineBanner, Input, Spinner } from 'br-inova-design-system';
import { callApi, errorMessage } from '../api/apiError';
import { itensApi } from '../api/client';
import { itensKey, movimentacoesKey, projetosKey } from '../api/queries';
import { useAvisos } from '../hooks/useAvisos';
import { baixarArquivo, montarArquivo, nomeDoArquivo } from '../lib/exportar';
import { formatQuantity } from '../lib/format';
import { COLUNAS_HISTORICO_EXPORTAR } from '../lib/historicoExport';
import { norm } from '../lib/text';
import type { MovimentacaoResponseDto } from '../api/generated';

interface Props {
  /** The item to delete; `null` keeps the dialog closed. */
  item: { id: number; codigo: string; descricao: string } | null;
  onClose: () => void;
  /** Called after the item and its history were deleted. */
  onExcluido: () => void;
}

/** Every movement of the item, page by page (for the export before deleting). */
async function todoOHistorico(id: number): Promise<MovimentacaoResponseDto[]> {
  const todas: MovimentacaoResponseDto[] = [];
  for (let pagina = 1; pagina <= 100; pagina++) {
    const resposta = await callApi(() =>
      itensApi.itemMovimentacoesControllerListarDoItem({
        id,
        page: pagina,
        pageSize: 100,
      }),
    );
    todas.push(...resposta.items);
    if (pagina >= resposta.meta.totalPages) break;
  }
  return todas;
}

/**
 * Confirmation to delete an item together with its whole history (only an
 * Admin sees it; the server refuses anyone else). It shows what will be erased
 * (name, code, movements, balance), says that it cannot be undone, blocks the
 * deletion while the item is linked to projects (listing them; only its own
 * projeto and the still-active projetos of its movements block it, inactive
 * ones are just reported), asks for the item code to be typed, and offers to
 * export the history first. One request
 * at a time: the button is disabled while it runs, so a double click cannot
 * send it twice.
 */
export function ExcluirItem({ item, onClose, onExcluido }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const [digitado, setDigitado] = useState('');
  const [exportando, setExportando] = useState(false);

  const previaQ = useQuery({
    queryKey: [...itensKey, 'exclusao', item?.id],
    queryFn: () =>
      callApi(() => itensApi.itensControllerPreviaExclusao({ id: item!.id })),
    enabled: !!item,
    // What will be deleted must be the current state, never a cached one.
    staleTime: 0,
    gcTime: 0,
  });

  // The native dialog: modal, traps the focus and closes with Esc.
  useEffect(() => {
    const el = dialogo.current;
    if (!el) return;
    if (item && !el.open) {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    }
    if (!item && el.open) {
      if (typeof el.close === 'function') el.close();
      else el.removeAttribute('open');
    }
  }, [item]);

  const excluir = useMutation({
    mutationFn: () =>
      callApi(() => itensApi.itensControllerRemove({ id: item!.id })),
    onSuccess: async () => {
      // The item, its history, the alerts (bell) and the cached lists are all stale now.
      await queryClient.invalidateQueries({ queryKey: itensKey });
      await queryClient.invalidateQueries({ queryKey: movimentacoesKey });
      await queryClient.invalidateQueries({ queryKey: projetosKey });
      avisar({
        tom: 'success',
        texto: `Item ${item?.codigo} excluído, junto com o seu histórico.`,
      });
      onExcluido();
    },
  });

  // One dialog serves every item: what is left of the previous one (the typed code,
  // the "deleted" or "failed" state of the request) must not carry over to the next.
  const { reset: zerarExclusao } = excluir;
  useEffect(() => {
    setDigitado('');
    zerarExclusao();
  }, [item?.id, zerarExclusao]);

  if (!item) {
    return (
      <dialog ref={dialogo} className="app-dialog" aria-label="Excluir item" />
    );
  }

  const previa = previaQ.data;
  const confere =
    norm(digitado.trim()) === norm(item.codigo.trim()) ||
    (!!digitado.trim() &&
      norm(digitado.trim()) === norm(item.descricao.trim()));
  const bloqueado = !!previa?.bloqueado;
  const podeConfirmar =
    !!previa &&
    !bloqueado &&
    confere &&
    !excluir.isPending &&
    !excluir.isSuccess;

  const exportar = async () => {
    setExportando(true);
    try {
      const historico = await todoOHistorico(item.id);
      const nome = nomeDoArquivo(`historico-${item.codigo}`, 'csv');
      baixarArquivo(
        montarArquivo('csv', COLUNAS_HISTORICO_EXPORTAR, historico),
        nome,
      );
      avisar({
        tom: 'success',
        texto: `${nome} exportado (${historico.length} ${
          historico.length === 1 ? 'linha' : 'linhas'
        }).`,
      });
    } catch (error) {
      avisar({
        tom: 'danger',
        texto: `Não foi possível exportar: ${errorMessage(error)}`,
      });
    } finally {
      setExportando(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (podeConfirmar) excluir.mutate();
  };

  return (
    <dialog
      ref={dialogo}
      className="app-dialog"
      aria-labelledby="excluir-item-titulo"
      onCancel={event => {
        // Esc closes it, but not while the deletion is running.
        if (excluir.isPending) event.preventDefault();
        else onClose();
      }}
    >
      <form className="app-dialog__body" onSubmit={submit} noValidate>
        <h2 id="excluir-item-titulo" className="app-h3">
          Excluir item e histórico
        </h2>

        <div className="app-stack-1">
          <span className="app-strong app-descricao">
            <span className="app-code">{item.codigo}</span> — {item.descricao}
          </span>
        </div>

        {previaQ.isLoading && (
          <Spinner label="Verificando o que será apagado…" />
        )}
        {previaQ.isError && (
          <InlineBanner tone="danger">
            {errorMessage(previaQ.error)}
          </InlineBanner>
        )}

        {previa && (
          <>
            <ul className="app-dialog__resumo">
              <li>
                Movimentações do histórico que serão apagadas:{' '}
                <strong>{previa.movimentacoes}</strong>
              </li>
              <li>
                Saldo atual:{' '}
                <strong>{formatQuantity(previa.saldo, previa.unidade)}</strong>
                {previa.saldo > 0 && ' (o item ainda tem estoque)'}
              </li>
              {(previa.temImagem || previa.temManual) && (
                <li>
                  Arquivos que serão apagados:{' '}
                  <strong>
                    {[
                      previa.temImagem && 'imagem',
                      previa.temManual && 'manual (PDF)',
                    ]
                      .filter(Boolean)
                      .join(' e ')}
                  </strong>
                </li>
              )}
            </ul>

            {bloqueado ? (
              <InlineBanner tone="danger">
                <div className="app-stack-1">
                  <span>
                    Este item está vinculado a projetos e não pode ser excluído:
                    a exclusão alteraria o gasto deles. Remova o vínculo antes.
                    Projetos inativos, só nas movimentações, não impedem.
                  </span>
                  <ul className="app-dialog__projetos">
                    {previa.projetos.map(projeto => (
                      <li key={projeto.id}>
                        <span className="app-code">{projeto.codigo}</span> —{' '}
                        {projeto.nome}
                        {!projeto.ativo && ' (inativo)'}
                      </li>
                    ))}
                  </ul>
                </div>
              </InlineBanner>
            ) : (
              <>
                {previa.projetos.length > 0 && (
                  <InlineBanner tone="warning">
                    <div className="app-stack-1">
                      <span>
                        As movimentações deste item estão ligadas a projetos já
                        inativados. Excluir o item apaga essas movimentações do
                        histórico deles.
                      </span>
                      <ul className="app-dialog__projetos">
                        {previa.projetos.map(projeto => (
                          <li key={projeto.id}>
                            <span className="app-code">{projeto.codigo}</span> —{' '}
                            {projeto.nome} (inativo)
                          </li>
                        ))}
                      </ul>
                    </div>
                  </InlineBanner>
                )}
                <InlineBanner tone="danger">
                  <strong>Esta ação não pode ser desfeita.</strong> O item e
                  todo o seu histórico de entradas e saídas serão apagados de
                  forma definitiva.
                  {previa.saldo > 0 &&
                    ` Atenção: o item ainda tem ${formatQuantity(previa.saldo, previa.unidade)} em estoque.`}
                </InlineBanner>

                <Input
                  label={`Digite o código ${item.codigo} para confirmar`}
                  autoComplete="off"
                  value={digitado}
                  disabled={excluir.isPending}
                  onChange={event => setDigitado(event.target.value)}
                />
              </>
            )}
          </>
        )}

        {excluir.isError && (
          <InlineBanner tone="danger">
            {errorMessage(excluir.error)} Nada foi apagado.
          </InlineBanner>
        )}

        <div className="app-actions">
          <Button
            type="button"
            variant="secondary"
            loading={exportando}
            disabled={exportando || excluir.isPending}
            onClick={exportar}
          >
            Exportar histórico (CSV)
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={excluir.isPending}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="danger"
            loading={excluir.isPending}
            disabled={!podeConfirmar}
          >
            Excluir definitivamente
          </Button>
        </div>
      </form>
    </dialog>
  );
}
