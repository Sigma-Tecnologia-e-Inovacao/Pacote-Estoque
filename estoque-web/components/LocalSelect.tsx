import { useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input } from 'br-inova-design-system';
import type { LocalizacaoNoDto, LocalizacaoResponseDto } from '../api/generated';
import { arvoreDeLocaisQuery, localizacoesQuery } from '../api/queries';
import { formatNumber, formatQuantity } from '../lib/format';
import { ArvoreDeLocais } from './ArvoreDeLocais';
import { DialogoModal } from './DialogoModal';

interface LocalSelectProps {
  /**
   * CAMINHO do local escolhido ("Armário A > Gaveta 3"), ou null. É o texto de exibição que o servidor grava no item
   * e que ele resolve de volta para o id do local; o nome sozinho não serve (pode se repetir em pais diferentes).
   * Ignorado quando `onChangeId` é passado.
   */
  value?: string | null;
  onChange?: (value: string | null) => void;
  /**
   * Modo por id: o valor é o `id` do local (`valueId`) e a escolha sai por `onChangeId`. Usado onde o servidor
   * pede o id (endereço do lançamento, filtro do relatório).
   */
  valueId?: number | null;
  onChangeId?: (id: number | null) => void;
  /**
   * Modo de filtro: qualquer nível pode ser escolhido, não só o local sem nada dentro (escolher "Estante" filtra a
   * Estante inteira), e entram os locais de sistema e os inativos (têm histórico).
   */
  paraFiltro?: boolean;
  /**
   * O que o item tem em cada endereço. Os locais com saldo aparecem em destaque na árvore, com a quantidade ao lado.
   * Sozinho (destino), só informa; com `somenteComSaldo`, são os únicos que podem ser escolhidos.
   */
  saldos?: Array<{ localizacaoId: number; quantidade: number }>;
  /** Unidade das quantidades de `saldos`. */
  unidade?: string;
  /** Origem do saldo: só se escolhe um endereço que tem saldo, e a quantidade disponível aparece sob o campo. */
  somenteComSaldo?: boolean;
  label?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  /** Texto do campo enquanto nada foi escolhido. */
  placeholder?: string;
}

const caminhoDe = (l: LocalizacaoResponseDto): string => l.caminho ?? l.nome;

/**
 * A árvore de GET /v1/localizacoes/arvore em lista (cada nó sem os filhos), na ordem da árvore. Com `incluirInativos`,
 * traz também os inativos e os de sistema: é o que o filtro e os caminhos do histórico precisam.
 */
export function achatarArvoreDeLocais(nos: LocalizacaoNoDto[]): LocalizacaoResponseDto[] {
  return nos.flatMap(({ filhos, ...local }) => [local, ...achatarArvoreDeLocais(filhos ?? [])]);
}

/**
 * Seletor de local: um campo que mostra o caminho escolhido e, ao clicar, abre um modal com a árvore de locais
 * (`ArvoreDeLocais`): recolhida, só com os locais de cima, que se expandem para mostrar o que tem dentro. Só o local
 * que pode guardar item (ativo, sem locais ativos dentro e que não é de sistema) pode ser escolhido; os outros
 * aparecem em cinza e servem para abrir o caminho. Não cria local (isso é feito em Gerenciamento).
 */
export function LocalSelect({
  label = 'Localização',
  value = null,
  onChange,
  valueId = null,
  onChangeId,
  paraFiltro = false,
  saldos,
  unidade,
  somenteComSaldo = false,
  error,
  hint,
  required,
  disabled,
  placeholder = 'Escolha a localização',
}: LocalSelectProps) {
  // O filtro precisa dos inativos (têm histórico), e a lista simples só traz os ativos: ele usa a árvore com inativos.
  const ativosQ = useQuery({ ...localizacoesQuery, enabled: !paraFiltro });
  const todosQ = useQuery({ ...arvoreDeLocaisQuery(true), enabled: paraFiltro });
  const locaisQ = paraFiltro ? todosQ : ativosQ;
  const lista = useMemo(
    () => (paraFiltro ? achatarArvoreDeLocais(todosQ.data?.itens ?? []) : (ativosQ.data ?? [])),
    [paraFiltro, todosQ.data, ativosQ.data],
  );
  const modoId = onChangeId !== undefined;
  const [aberto, setAberto] = useState(false);

  // O que aparece: o normal é só o que pode ser parte de um caminho (ativo, fora do sistema); o filtro e a origem
  // mostram tudo, porque o histórico e o saldo podem estar em locais inativos ou de sistema. O inativo nunca é
  // destino de lançamento: só o filtro o recebe na lista.
  const visiveis = useMemo(
    () => lista.filter(l => paraFiltro || somenteComSaldo || (l.ativo !== false && !l.sistema)),
    [lista, paraFiltro, somenteComSaldo],
  );
  const porId = useMemo(() => new Map(visiveis.map(l => [l.id, l])), [visiveis]);
  const comFilhos = useMemo(() => new Set(visiveis.filter(l => l.paiId != null && porId.has(l.paiId)).map(l => l.paiId as number)), [visiveis, porId]);

  const textoDoSaldo = (quantidade: number): string => (unidade ? formatQuantity(quantidade, unidade) : formatNumber(quantidade));
  const saldoPorId = useMemo(
    () => new Map((saldos ?? []).filter(s => s.quantidade > 0).map(s => [s.localizacaoId, textoDoSaldo(s.quantidade)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saldos, unidade],
  );

  const alvo = modoId ? (valueId !== null ? porId.get(valueId) : undefined) : value ? visiveis.find(l => caminhoDe(l) === value) : undefined;
  // Um texto antigo que não está mais na árvore continua visível no campo (e dá para trocá-lo).
  const textoDoCampo = alvo ? caminhoDe(alvo) : !modoId && value ? value : '';
  const temValor = modoId ? valueId !== null : value !== null && value !== '';

  const selecionavel = (local: LocalizacaoResponseDto): boolean =>
    somenteComSaldo ? saldoPorId.has(local.id) : paraFiltro ? true : !comFilhos.has(local.id);

  const escolher = (id: number) => {
    const local = porId.get(id);
    if (!local) return;
    setAberto(false);
    if (modoId) onChangeId?.(id);
    else onChange?.(caminhoDe(local));
  };
  const limpar = () => {
    setAberto(false);
    if (modoId) onChangeId?.(null);
    else onChange?.(null);
  };

  const abrir = () => {
    if (!disabled && !locaisQ.isLoading) setAberto(true);
  };
  const aoTeclar = (evento: KeyboardEvent<HTMLInputElement>) => {
    // Enter no campo não envia o formulário: abre a árvore.
    if (evento.key === 'Enter' || evento.key === ' ' || evento.key === 'ArrowDown') {
      evento.preventDefault();
      abrir();
    }
  };

  const disponivel = somenteComSaldo && alvo ? saldoPorId.get(alvo.id) : undefined;
  const explicacao = somenteComSaldo
    ? 'Escolha um endereço onde o item tem saldo (em destaque, com a quantidade ao lado).'
    : paraFiltro
      ? 'Escolha um local: vale ele e tudo o que está dentro dele.'
      : 'Abra os locais pela seta e escolha o endereço mais específico, o que não tem nada dentro.';

  return (
    <div className="app-local-campo">
      <Input
        label={label}
        role="combobox"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        readOnly
        className="app-local-campo__entrada"
        value={textoDoCampo}
        placeholder={placeholder}
        required={required}
        disabled={disabled || locaisQ.isLoading}
        error={error}
        hint={hint}
        onClick={abrir}
        onKeyDown={aoTeclar}
      />
      {disponivel && <p className="app-muted app-local-campo__disponivel">Disponível neste endereço: {disponivel}.</p>}

      {aberto && (
        <DialogoModal titulo={`Escolher ${label.toLowerCase()}`} onFechar={() => setAberto(false)} larga>
          <div className="app-dialog__body">
            <h3 className="app-h3">{label}</h3>
            <p className="app-muted">{explicacao}</p>
            <div className="app-arvore__quadro">
              {visiveis.length === 0 ? (
                <p className="app-muted">Nenhum local cadastrado.</p>
              ) : (
                <ArvoreDeLocais
                  locais={visiveis}
                  selecionavel={selecionavel}
                  selecionadoId={alvo?.id ?? null}
                  saldos={saldoPorId}
                  expandirAte={[...(alvo ? [alvo.id] : []), ...saldoPorId.keys()]}
                  rotulo={label}
                  onEscolher={escolher}
                />
              )}
            </div>
            <div className="app-actions">
              {!required && temValor && (
                <Button type="button" variant="ghost" onClick={limpar}>
                  Limpar escolha
                </Button>
              )}
              <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
                Cancelar
              </Button>
            </div>
          </div>
        </DialogoModal>
      )}
    </div>
  );
}
