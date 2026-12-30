import { Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage } from './auth/LoginPage';
import { RequireAuth, RequirePerfil } from './auth/guards';
import { AppShell } from './components/AppShell';
import { ConferenciaNfe, Entrada } from './pages/entrada';
import { Gerenciamento } from './pages/gerenciamento';
import { LerQr } from './pages/ler-qr';
import { Log } from './pages/log';
import { Manual } from './pages/manual';
import { Notificacoes } from './pages/notificacoes';
import { AlterarSenha, Perfil } from './pages/perfil';
import { Relatorio } from './pages/relatorio';
import { ItemForm, ItemHistorico, ItensList } from './pages/itens';
import { Saida } from './pages/saida';
import { Transferencia } from './pages/transferencia';
import { Administrativo } from './pages/administrativo';

/**
 * App-wide route table. Each module has its own folder under
 * `src/pages/<modulo>/`. Everything but `/login` needs a signed-in usuário;
 * writing screens need an editor and `/administrativo` and `/log` need an admin (the server
 * enforces the same rules on the API). The Dashboard is the home page.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/itens" element={<ItensList />} />
          <Route
            path="/itens/novo"
            element={
              <RequirePerfil nivel="editor">
                <ItemForm />
              </RequirePerfil>
            }
          />
          <Route
            path="/itens/:id/editar"
            element={
              <RequirePerfil nivel="editor">
                <ItemForm />
              </RequirePerfil>
            }
          />
          <Route path="/itens/:id/historico" element={<ItemHistorico />} />
          <Route
            path="/entrada"
            element={
              <RequirePerfil nivel="editor">
                <Entrada />
              </RequirePerfil>
            }
          />
          <Route
            path="/entrada/nota-fiscal"
            element={
              <RequirePerfil nivel="editor">
                <ConferenciaNfe />
              </RequirePerfil>
            }
          />
          <Route
            path="/saida"
            element={
              <RequirePerfil nivel="editor">
                <Saida />
              </RequirePerfil>
            }
          />
          <Route
            path="/ler-qr"
            element={
              <RequirePerfil nivel="editor">
                <LerQr />
              </RequirePerfil>
            }
          />
          <Route
            path="/transferencia"
            element={
              <RequirePerfil nivel="editor">
                <Transferencia />
              </RequirePerfil>
            }
          />
          <Route path="/gerenciamento" element={<Gerenciamento />} />
          <Route path="/dashboard" element={<Relatorio />} />
          <Route
            path="/relatorio"
            element={<Navigate to="/dashboard" replace />}
          />
          <Route path="/notificacoes" element={<Notificacoes />} />
          <Route path="/ajuda" element={<Manual />} />
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/perfil/senha" element={<AlterarSenha />} />
          <Route
            path="/administrativo"
            element={
              <RequirePerfil nivel="admin">
                <Administrativo />
              </RequirePerfil>
            }
          />
          {/* The users screen is now the first tab of the Administrativo screen. */}
          <Route
            path="/usuarios"
            element={<Navigate to="/administrativo?aba=usuarios" replace />}
          />
          <Route
            path="/log"
            element={
              <RequirePerfil nivel="admin">
                <Log />
              </RequirePerfil>
            }
          />
          {/* The old one-field register screens now live in the management screen. */}
          <Route
            path="/categorias/novo"
            element={<Navigate to="/gerenciamento?aba=categorias" replace />}
          />
          <Route
            path="/projetos/novo"
            element={<Navigate to="/gerenciamento?aba=projetos" replace />}
          />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
