import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, InlineBanner, Input } from 'br-inova-design-system';
import { callApi, errorMessage } from '../../api/apiError';
import { localTiposApi } from '../../api/client';
import type { LocalTipoResponseDto } from '../../api/generated';
import { locaisKey, tiposDeLocalQuery } from '../../api/queries';
import { useSessao } from '../../auth/session';
import { DialogoModal } from '../../components/DialogoModal';

/**
 * Cadastro dos tipos de local (Armário, Gaveta, Portaria...). A sigla, quando existe, é o prefixo do
 * código dos locais daquele tipo ("PRT-0007"); quem escolhe o tipo ao criar um local vê só o prefixo.
 * Editor e Admin cadastram e renomeiam; só o Admin inativa e reativa.
 */
export function TiposDeLocalDialogo({ onFechar }: { onFechar: () => void }) {
  const queryClient = useQueryClient();
  const { ehAdmin } = useSessao();
  const tiposQ = useQuery(tiposDeLocalQuery(true));
  const [editando, setEditando] = useState<LocalTipoResponseDto | null>(null);
  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [enviado, setEnviado] = useState(false);

  const limpar = () => {
    setEditando(null);
    setNome('');
    setSigla('');
    setEnviado(false);
  };

  const atualizar = () =>
    queryClient.invalidateQueries({ queryKey: locaisKey });

  const salvarM = useMutation({
    mutationFn: () => {
      const siglaLimpa = sigla.trim().toUpperCase();
      return editando
        ? callApi(() =>
            localTiposApi.localTiposControllerUpdate({
              id: editando.id,
              updateLocalTipoDto: {
                nome: nome.trim(),
                sigla: siglaLimpa || null,
              },
            }),
          )
        : callApi(() =>
            localTiposApi.localTiposControllerCreate({
              createLocalTipoDto: {
                nome: nome.trim(),
                ...(siglaLimpa ? { sigla: siglaLimpa } : {}),
              },
            }),
          );
    },
    onSuccess: async () => {
      limpar();
      await atualizar();
    },
  });

  const ativarM = useMutation({
    mutationFn: (tipo: LocalTipoResponseDto) =>
      callApi(() =>
        localTiposApi.localTiposControllerUpdate({
          id: tipo.id,
          updateLocalTipoDto: { ativo: !tipo.ativo },
        }),
      ),
    onSuccess: atualizar,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (!nome.trim()) return;
    salvarM.mutate();
  };

  const tipos = tiposQ.data?.itens ?? [];
  const erro = salvarM.error ?? ativarM.error ?? tiposQ.error;

  return (
    <DialogoModal
      titulo="Tipos de local"
      onFechar={onFechar}
      ocupado={salvarM.isPending}
      larga
    >
      <div className="app-dialog__body">
        <h3 className="app-h3">Tipos de local</h3>
        <span className="app-hint">
          O tipo diz o que o local é. Com sigla, o código dos locais do tipo
          começa por ela (ex.: PRT-0007).
        </span>
        {erro && (
          <InlineBanner tone="danger">{errorMessage(erro)}</InlineBanner>
        )}

        <ul className="app-tipos">
          {tipos.length === 0 && !tiposQ.isLoading && (
            <li className="app-muted">Nenhum tipo cadastrado.</li>
          )}
          {tipos.map(tipo => (
            <li key={tipo.id} className="app-tipos__linha">
              <span className="app-tipos__texto">
                <span className="app-strong">{tipo.nome}</span>
                {tipo.sigla && (
                  <span className="app-arvore__codigo">{tipo.sigla}-</span>
                )}
                <span className="app-muted">
                  {tipo.usos === 0
                    ? 'Sem uso'
                    : `${tipo.usos} ${tipo.usos === 1 ? 'local' : 'locais'}`}
                </span>
                {!tipo.ativo && <Badge variant="default">Inativo</Badge>}
              </span>
              <span className="app-row">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Editar tipo ${tipo.nome}`}
                  onClick={() => {
                    setEditando(tipo);
                    setNome(tipo.nome);
                    setSigla(tipo.sigla ?? '');
                    setEnviado(false);
                    salvarM.reset();
                  }}
                >
                  Editar
                </Button>
                {ehAdmin && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${tipo.ativo ? 'Inativar' : 'Reativar'} tipo ${tipo.nome}`}
                    onClick={() => ativarM.mutate(tipo)}
                    disabled={ativarM.isPending}
                  >
                    {tipo.ativo ? 'Inativar' : 'Reativar'}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>

        <form
          className="app-stack-1"
          onSubmit={submit}
          noValidate
          aria-label={editando ? 'Editar tipo' : 'Novo tipo'}
        >
          <span className="app-strong">
            {editando ? `Editar tipo “${editando.nome}”` : 'Novo tipo'}
          </span>
          <div className="app-form-grid">
            <Input
              label="Nome"
              required
              value={nome}
              maxLength={60}
              disabled={salvarM.isPending}
              error={enviado && !nome.trim() ? 'Informe o nome.' : undefined}
              onChange={event => {
                setNome(event.target.value);
                if (salvarM.isError) salvarM.reset();
              }}
            />
            <Input
              label="Sigla"
              value={sigla}
              maxLength={10}
              disabled={salvarM.isPending}
              hint="Opcional. Prefixo do código, só letras (ex.: PRT)."
              onChange={event => {
                setSigla(event.target.value);
                if (salvarM.isError) salvarM.reset();
              }}
            />
          </div>
          <div className="app-actions">
            {editando && (
              <Button
                type="button"
                variant="ghost"
                onClick={limpar}
                disabled={salvarM.isPending}
              >
                Cancelar edição
              </Button>
            )}
            <Button type="submit" loading={salvarM.isPending}>
              {editando ? 'Salvar tipo' : 'Cadastrar tipo'}
            </Button>
          </div>
        </form>

        <div className="app-actions">
          <Button variant="secondary" onClick={onFechar}>
            Fechar
          </Button>
        </div>
      </div>
    </DialogoModal>
  );
}
