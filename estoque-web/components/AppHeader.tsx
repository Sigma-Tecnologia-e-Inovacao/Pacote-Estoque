import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CountBadge, Icon } from 'br-inova-design-system';
import { useSessao } from '../auth/session';
import { logoUrl } from '../lib/logo';
import { env } from '../config/env';
import { useNotificacoes } from '../hooks/useNotificacoes';
import { AppIcon } from './AppIcon';
import type { AppIconName } from './AppIcon';
import { MenuAvatar } from './MenuAvatar';
import { NotificacoesBell } from './NotificacoesBell';

/** Below `lg` (1024px) of the reference app; same breakpoint as the `@media` of the sidebar in `styles/index.css`. */
const DRAWER_QUERY = '(max-width: 1023px)';

interface NavItem {
  label: string;
  to: string;
  icon: AppIconName;
  /** Who sees it: everyone signed in (default), editors, or admins. */
  para?: 'editor' | 'admin';
  /** Is this item the current place? */
  active: (pathname: string, hash: string) => boolean;
}

const NAV: NavItem[] = [
  {
    label: 'Dashboard',
    to: '/dashboard',
    icon: 'chart',
    active: path => path.startsWith('/dashboard'),
  },
  {
    label: 'Itens',
    to: '/itens',
    icon: 'cube',
    active: path => path === '/itens' || path.startsWith('/itens/'),
  },
  {
    label: 'Entrada',
    to: '/entrada',
    icon: 'arrow-down-tray',
    para: 'editor',
    active: path => path === '/entrada',
  },
  {
    label: 'Saída',
    to: '/saida',
    icon: 'arrow-up-tray',
    para: 'editor',
    active: path => path === '/saida',
  },
  {
    label: 'Ler QR',
    to: '/ler-qr',
    icon: 'qr-code',
    para: 'editor',
    active: path => path === '/ler-qr',
  },
  {
    label: 'Gerenciamento',
    to: '/gerenciamento',
    icon: 'adjustments',
    active: path => path.startsWith('/gerenciamento'),
  },
  {
    label: 'Administrativo',
    to: '/administrativo',
    icon: 'users',
    para: 'admin',
    active: path =>
      path.startsWith('/administrativo') || path.startsWith('/usuarios'),
  },
  {
    label: 'Log',
    to: '/log',
    icon: 'list-bullet',
    para: 'admin',
    active: path => path.startsWith('/log'),
  },
  {
    label: 'Notificações',
    to: '/notificacoes',
    icon: 'bell',
    active: path => path.startsWith('/notificacoes'),
  },
];

/** `matchMedia` does not exist everywhere (e.g. jsdom): then assume a wide screen. */
function telaPequena(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia(DRAWER_QUERY).matches
  );
}

/**
 * Top bar (hamburger, logo, name, red rule, bell, user) and the sidebar menu.
 * The bar is sticky and full width; the sidebar is a column of the app shell
 * (a drawer with an overlay below 1024px), so it never covers the content.
 * The hamburger only exists below 1024px, where it opens and closes the drawer
 * (as in the reference app; above it the sidebar is always visible).
 */
export function AppHeader() {
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const { podeEditar, ehAdmin } = useSessao();
  // Same source as the bell and the page: the sidebar shows the unread count too.
  const { totalNaoLidas } = useNotificacoes();
  const itensDoMenu = NAV.filter(
    item => !item.para || (item.para === 'admin' ? ehAdmin : podeEditar),
  );
  // Open by default on wide screens, closed (drawer) on small ones.
  const [aberto, setAberto] = useState(() => !telaPequena());

  // Crossing the breakpoint resets to the default of the new size.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(DRAWER_QUERY);
    const aoMudar = () => setAberto(!media.matches);
    media.addEventListener('change', aoMudar);
    return () => media.removeEventListener('change', aoMudar);
  }, []);

  // Esc closes the drawer.
  useEffect(() => {
    if (!aberto || !telaPequena()) return;
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAberto(false);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aberto]);

  return (
    <>
      <header className="app-header">
        <button
          type="button"
          className="app-icon-button app-icon-button--burger"
          aria-label={aberto ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={aberto}
          aria-controls="app-sidebar"
          onClick={() => setAberto(valor => !valor)}
        >
          <Icon name={aberto ? 'close' : 'menu'} size={24} strokeWidth={2} />
        </button>

        <Link
          className="app-logo"
          to="/dashboard"
          aria-label={`${env.appName} — Calçados Beira Rio`}
        >
          <img
            className="app-logo__img"
            src={logoUrl}
            alt="Calçados Beira Rio"
          />
          <span className="app-logo__title">{env.appName}</span>
        </Link>

        <div className="app-header__rule" aria-hidden="true" />

        <NotificacoesBell />

        <MenuAvatar />
      </header>

      <div
        className={aberto ? 'app-overlay app-overlay--open' : 'app-overlay'}
        aria-hidden="true"
        onClick={() => setAberto(false)}
      />

      <aside
        id="app-sidebar"
        className={aberto ? 'app-side app-side--open' : 'app-side'}
      >
        <nav className="app-nav" aria-label="Principal">
          {itensDoMenu.map(item => {
            const current = item.active(pathname, hash);
            return (
              <button
                key={item.label}
                type="button"
                className="app-nav__button"
                aria-current={current ? 'page' : undefined}
                onClick={() => {
                  if (telaPequena()) setAberto(false);
                  navigate(item.to);
                }}
              >
                <AppIcon name={item.icon} size={24} />
                {item.label}
                {item.to === '/notificacoes' && (
                  <CountBadge
                    count={totalNaoLidas}
                    className="app-nav__count"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <Link
          className="app-nav__button app-side__ajuda"
          to="/ajuda"
          aria-current={pathname === '/ajuda' ? 'page' : undefined}
          title="Abre o manual do usuário"
          onClick={() => {
            if (telaPequena()) setAberto(false);
          }}
        >
          <AppIcon name="question-mark-circle" size={24} />
          Ajuda
        </Link>
      </aside>
    </>
  );
}
