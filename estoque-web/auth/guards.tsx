import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  EmptyState,
  ErrorState,
  Spinner,
} from 'br-inova-design-system';
import { useQueryClient } from '@tanstack/react-query';
import { meKey, useSessao } from './session';
import { AppIcon } from '../components/AppIcon';
import { PageLayout } from '../components/PageLayout';

/**
 * Everything but the login screen needs a signed-in usuário: without one the
 * visitor is sent to `/login` (and brought back afterwards). The server
 * refuses the data anyway; this is what keeps the screens from flashing.
 */
export function RequireAuth() {
  const { usuario, carregando, erro } = useSessao();
  const queryClient = useQueryClient();
  const location = useLocation();

  if (carregando) {
    return (
      <div className="app-center">
        <Spinner size="lg" label="Verificando o acesso…" />
      </div>
    );
  }
  if (erro) {
    return (
      <div className="app-center">
        <ErrorState
          title="Não foi possível verificar o acesso"
          message="Verifique a conexão com o servidor e tente novamente."
          onRetry={() => queryClient.invalidateQueries({ queryKey: meKey })}
        />
      </div>
    );
  }
  if (!usuario) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

/** Screen shown when the profile of the usuário does not allow the page. */
export function AcessoNegado() {
  const navigate = useNavigate();
  return (
    <PageLayout>
      <EmptyState
        icon={<AppIcon name="adjustments" size={48} />}
        title="Acesso negado"
        description="Seu perfil não tem permissão para acessar esta página."
        action={
          <Button variant="secondary" onClick={() => navigate('/dashboard')}>
            Voltar para o Dashboard
          </Button>
        }
      />
    </PageLayout>
  );
}

/**
 * Route that needs a profile level. A usuário without it who types the
 * address gets the "Acesso negado" screen instead of the page.
 */
export function RequirePerfil({
  nivel,
  children,
}: {
  nivel: 'editor' | 'admin';
  children: ReactNode;
}) {
  const { podeEditar, ehAdmin } = useSessao();
  const permitido = nivel === 'admin' ? ehAdmin : podeEditar;
  return permitido ? <>{children}</> : <AcessoNegado />;
}
