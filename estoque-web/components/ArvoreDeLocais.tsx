import { useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Badge } from 'br-inova-design-system';
import type { LocalizacaoResponseDto } from '../api/generated';

interface ArvoreDeLocaisProps {
  /** Os locais que aparecem (já filtrados por quem chama). Um filho cujo pai não está na lista não é alcançável. */
  locais: LocalizacaoResponseDto[];
  /** O local pode ser escolhido? Os que não podem aparecem em cinza (um pai que só guarda locais dentro dele, por exemplo). */
  selecionavel: (local: LocalizacaoResponseDto) => boolean;
  selecionadoId: number | null;
  /** Texto à direita do local (a quantidade que o item tem ali). Os locais que o têm ficam em destaque. */
  saldos?: Map<number, string>;
  /** Locais que abrem já expandidos até eles (o escolhido e os que têm saldo). */
  expandirAte?: number[];
  rotulo: string;
  onEscolher: (id: number) => void;
}

const porNome = (a: LocalizacaoResponseDto, b: LocalizacaoResponseDto): number => a.nome.localeCompare(b.nome, 'pt-BR');

/**
 * Árvore de locais (Tree View): começa recolhida, só com os locais de cima, e cada um se expande para mostrar o que
 * tem dentro. Clicar na seta (ou ArrowRight/ArrowLeft) expande e recolhe; clicar no local (ou Enter/Espaço) escolhe, se ele
 * puder ser escolhido; senão, só expande. Setas para cima e para baixo percorrem o que está visível.
 */
export function ArvoreDeLocais({ locais, selecionavel, selecionadoId, saldos, expandirAte = [], rotulo, onEscolher }: ArvoreDeLocaisProps) {
  const { porId, filhosDe, raizes } = useMemo(() => {
    const porId = new Map(locais.map(l => [l.id, l]));
    const filhosDe = new Map<number, LocalizacaoResponseDto[]>();
    const raizes: LocalizacaoResponseDto[] = [];
    for (const l of locais) {
      const pai = l.paiId ?? null;
      if (pai === null) raizes.push(l);
      else if (porId.has(pai)) (filhosDe.get(pai) ?? filhosDe.set(pai, []).get(pai)!).push(l);
    }
    raizes.sort(porNome);
    for (const lista of filhosDe.values()) lista.sort(porNome);
    return { porId, filhosDe, raizes };
  }, [locais]);

  // Abre já com os pais de quem foi pedido (o escolhido e os que têm saldo) expandidos; o resto fica recolhido.
  const [expandidos, setExpandidos] = useState<Set<number>>(() => {
    const abertos = new Set<number>();
    for (const id of expandirAte) {
      let atual = porId.get(id)?.paiId ?? null;
      const vistos = new Set<number>();
      while (atual !== null && porId.has(atual) && !vistos.has(atual)) {
        vistos.add(atual);
        abertos.add(atual);
        atual = porId.get(atual)?.paiId ?? null;
      }
    }
    return abertos;
  });

  /** O que está à vista, de cima para baixo, com a profundidade de cada um. */
  const visiveis = useMemo(() => {
    const lista: Array<{ local: LocalizacaoResponseDto; nivel: number }> = [];
    const descer = (no: LocalizacaoResponseDto, nivel: number) => {
      lista.push({ local: no, nivel });
      if (expandidos.has(no.id)) for (const filho of filhosDe.get(no.id) ?? []) descer(filho, nivel + 1);
    };
    for (const raiz of raizes) descer(raiz, 1);
    return lista;
  }, [raizes, filhosDe, expandidos]);

  const [foco, setFoco] = useState<number | null>(selecionadoId ?? null);
  const focoValido = visiveis.some(v => v.local.id === foco) ? foco : (visiveis[0]?.local.id ?? null);
  const linhas = useRef(new Map<number, HTMLDivElement>());

  const alternar = (id: number) =>
    setExpandidos(atual => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  const irPara = (id: number | undefined) => {
    if (id === undefined) return;
    setFoco(id);
    linhas.current.get(id)?.focus();
  };

  const agir = (local: LocalizacaoResponseDto) => {
    if (selecionavel(local)) onEscolher(local.id);
    else if ((filhosDe.get(local.id)?.length ?? 0) > 0) alternar(local.id);
  };

  const teclado = (evento: KeyboardEvent<HTMLDivElement>, indice: number) => {
    const { local } = visiveis[indice];
    const temFilhos = (filhosDe.get(local.id)?.length ?? 0) > 0;
    switch (evento.key) {
      case 'ArrowDown':
        evento.preventDefault();
        irPara(visiveis[indice + 1]?.local.id);
        break;
      case 'ArrowUp':
        evento.preventDefault();
        irPara(visiveis[indice - 1]?.local.id);
        break;
      case 'Home':
        evento.preventDefault();
        irPara(visiveis[0]?.local.id);
        break;
      case 'End':
        evento.preventDefault();
        irPara(visiveis.at(-1)?.local.id);
        break;
      case 'ArrowRight':
        evento.preventDefault();
        if (temFilhos && !expandidos.has(local.id)) alternar(local.id);
        else if (temFilhos) irPara(visiveis[indice + 1]?.local.id);
        break;
      case 'ArrowLeft':
        evento.preventDefault();
        if (temFilhos && expandidos.has(local.id)) alternar(local.id);
        else if (local.paiId != null && porId.has(local.paiId)) irPara(local.paiId);
        break;
      case 'Enter':
      case ' ':
        evento.preventDefault();
        agir(local);
        break;
    }
  };

  return (
    <div className="app-arvore" role="tree" aria-label={rotulo}>
      {visiveis.map(({ local, nivel }, indice) => {
        const temFilhos = (filhosDe.get(local.id)?.length ?? 0) > 0;
        const aberto = expandidos.has(local.id);
        const escolhivel = selecionavel(local);
        const saldo = saldos?.get(local.id);
        const classes = [
          'app-arvore__linha',
          selecionadoId === local.id ? 'app-arvore__linha--escolhida' : '',
          saldo ? 'app-arvore__linha--destaque' : '',
          escolhivel ? '' : 'app-arvore__linha--inerte',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <div
            key={local.id}
            ref={elemento => {
              if (elemento) linhas.current.set(local.id, elemento);
              else linhas.current.delete(local.id);
            }}
            role="treeitem"
            aria-level={nivel}
            aria-expanded={temFilhos ? aberto : undefined}
            aria-selected={selecionadoId === local.id}
            aria-disabled={escolhivel ? undefined : true}
            tabIndex={focoValido === local.id ? 0 : -1}
            className={classes}
            style={{ paddingInlineStart: `calc(var(--space-2) + ${(nivel - 1) * 1.5}rem)` }}
            onFocus={() => setFoco(local.id)}
            onClick={() => agir(local)}
            onKeyDown={evento => teclado(evento, indice)}
          >
            {temFilhos ? (
              <button
                type="button"
                tabIndex={-1}
                className="app-arvore__seta"
                aria-label={`${aberto ? 'Recolher' : 'Expandir'} ${local.nome}`}
                onClick={evento => {
                  evento.stopPropagation();
                  alternar(local.id);
                }}
              >
                <span aria-hidden="true" className={aberto ? 'app-arvore__seta-icone app-arvore__seta-icone--aberta' : 'app-arvore__seta-icone'}>
                  ›
                </span>
              </button>
            ) : (
              <span className="app-arvore__seta app-arvore__seta--vazia" aria-hidden="true" />
            )}
            <span className="app-arvore__nome">{local.nome}</span>
            {local.sistema && <Badge variant="default">Sistema</Badge>}
            {local.ativo === false && <Badge variant="default">Inativo</Badge>}
            {saldo && <span className="app-arvore__saldo">{saldo}</span>}
          </div>
        );
      })}
    </div>
  );
}
