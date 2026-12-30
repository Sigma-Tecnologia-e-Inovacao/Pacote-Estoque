import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { PageLayout } from '../../components/PageLayout';
import { Usuarios } from '../usuarios';

/**
 * Administrative screen (admin only): the usuários (contas de acesso e perfis). The database is fixed by the
 * server's configuration, so there is no environment switch here (the old `?aba=` links still open this screen).
 */
export function Administrativo() {
  return (
    <PageLayout>
      <CabecalhoPagina
        title="Administrativo"
        description="Contas de acesso e perfis de permissão."
      />
      <Usuarios incorporado />
    </PageLayout>
  );
}
