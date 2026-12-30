import { Outlet } from 'react-router-dom';
import { AppHeader } from './AppHeader';

/** Frame of every signed-in screen: top bar, side menu and the page. */
export function AppShell() {
  return (
    <div className="app-shell">
      <a
        className="app-skip"
        href="#conteudo-principal"
        onClick={event => {
          // Moves the focus without putting a hash in the address (the router owns the URL).
          event.preventDefault();
          const conteudo = document.getElementById('conteudo-principal');
          conteudo?.focus();
          conteudo?.scrollIntoView?.();
        }}
      >
        Pular para o conteúdo
      </a>
      <AppHeader />
      <div id="conteudo-principal" tabIndex={-1} className="app-shell__main">
        <Outlet />
      </div>
    </div>
  );
}
