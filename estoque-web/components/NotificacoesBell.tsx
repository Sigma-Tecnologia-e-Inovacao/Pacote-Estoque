import { useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnchoredPopover, CountBadge, Icon } from 'br-inova-design-system';
import { errorMessage } from '../api/apiError';
import { useNotificacoes } from '../hooks/useNotificacoes';
import { comPlural } from '../lib/format';
import { ehNaoLida } from '../lib/notificacoes';
import { AppIcon } from './AppIcon';

/** The popover shows the latest alerts; the page lists all of them. */
const NO_POPOVER = 20;

/**
 * Bell of the top bar. Counter, list and page read the same notifications
 * (`useNotificacoes`) and use the same rule of "unread", so the number on the
 * bell is always the number of unread ones in the list. With none unread
 * there is no badge.
 */
export function NotificacoesBell() {
  const navigate = useNavigate();
  const botao = useRef<HTMLButtonElement>(null);
  const [aberto, setAberto] = useState(false);
  // Left edge of the panel: it opens to the LEFT of the bell, its right edge on the bell's.
  const [esquerda, setEsquerda] = useState<number | undefined>(undefined);

  // The panel keeps its own width (set in CSS); only where it starts changes. The
  // design-system popover still keeps it inside the screen.
  useLayoutEffect(() => {
    if (!aberto) return undefined;
    const alinhar = () => {
      const painel = document.querySelector<HTMLElement>('.app-notif-pop');
      const icone = botao.current;
      if (!painel || !icone) return;
      setEsquerda(icone.getBoundingClientRect().right - painel.offsetWidth);
    };
    alinhar();
    window.addEventListener('resize', alinhar);
    return () => window.removeEventListener('resize', alinhar);
  }, [aberto]);
  const {
    notificacoes,
    lidas,
    totalNaoLidas,
    isLoading,
    isError,
    error,
    refetch,
    marcarComoLida,
    marcarTodasComoLidas,
  } = useNotificacoes();

  return (
    <>
      <button
        ref={botao}
        type="button"
        className="app-icon-button"
        aria-label={
          totalNaoLidas === 0
            ? 'Notificações: nenhuma não lida'
            : `Notificações: ${comPlural(totalNaoLidas, 'não lida', 'não lidas')}`
        }
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => setAberto(valor => !valor)}
      >
        <Icon name="bell" size={24} />
        <CountBadge count={totalNaoLidas} />
      </button>

      <AnchoredPopover
        open={aberto}
        anchor={botao.current}
        anchorX={esquerda}
        onClose={() => setAberto(false)}
        ariaLabel="Notificações"
        className="app-notif-pop"
      >
        <div className="app-notif">
          <div className="app-notif__head">
            <span className="app-notif__title">Notificações</span>
            <button
              type="button"
              className="app-notif__link"
              disabled={totalNaoLidas === 0}
              onClick={marcarTodasComoLidas}
            >
              Marcar todas como lidas
            </button>
          </div>

          <div className="app-notif__body">
            {isError ? (
              <div className="app-notif__empty">
                <span>Erro ao carregar notificações.</span>
                <span className="app-hint">{errorMessage(error)}</span>
                <button
                  type="button"
                  className="app-notif__link"
                  onClick={() => refetch()}
                >
                  Tentar de novo
                </button>
              </div>
            ) : isLoading ? (
              <div className="app-notif__empty">Carregando…</div>
            ) : notificacoes.length === 0 ? (
              <div className="app-notif__empty">Nenhuma notificação.</div>
            ) : (
              notificacoes.slice(0, NO_POPOVER).map(notificacao => (
                <button
                  key={notificacao.id}
                  type="button"
                  className={
                    ehNaoLida(notificacao, lidas)
                      ? 'app-notif__item app-notif__item--unread'
                      : 'app-notif__item'
                  }
                  onClick={() => {
                    marcarComoLida(notificacao.id);
                    setAberto(false);
                    navigate(`/itens/${notificacao.itemId}/historico`);
                  }}
                >
                  <span className="app-notif__item-title">
                    {notificacao.titulo}
                  </span>
                  <span className="app-notif__item-sub app-descricao">
                    {notificacao.descricao}
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="app-notif__foot">
            <button
              type="button"
              className="app-notif__link"
              onClick={() => {
                setAberto(false);
                navigate('/notificacoes');
              }}
            >
              Ver todas as notificações <AppIcon name="arrow-right" size={16} />
            </button>
          </div>
        </div>
      </AnchoredPopover>
    </>
  );
}
