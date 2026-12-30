import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { callApi } from '../api/apiError';
import { authApi } from '../api/client';
import { meKey, PERFIL_LABEL, useSessao } from '../auth/session';
import { AppIcon } from './AppIcon';
import { MenuPopover } from './MenuPopover';

function iniciais(nome: string): string {
  return (
    nome
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(parte => parte[0])
      .join('')
      .toUpperCase() || '?'
  );
}

/**
 * The user of the top bar: avatar, name and profile. Clicking opens a menu
 * with who is signed in and Perfil, Alterar senha and Sair. It closes on a
 * click outside and on Esc, and works with the keyboard (Enter opens it, the
 * arrows move, Enter chooses).
 */
export function MenuAvatar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { usuario } = useSessao();
  const [ancora, setAncora] = useState<HTMLElement | null>(null);
  const [aberto, setAberto] = useState(false);

  const sair = useMutation({
    mutationFn: () => callApi(() => authApi.authControllerLogout()),
    onSettled: () => {
      // Even if the call failed, this browser stops acting as that usuário.
      queryClient.clear();
      queryClient.setQueryData(meKey, null);
      navigate('/login', { replace: true });
    },
  });

  const nome = usuario?.nome ?? '';
  const perfil = usuario ? PERFIL_LABEL[usuario.perfil] : '';

  return (
    <>
      <button
        type="button"
        className="app-user"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={`Menu do usuário ${nome}`}
        onClick={event => {
          setAncora(event.currentTarget);
          setAberto(valor => !valor);
        }}
      >
        <span className="app-avatar" aria-hidden="true">
          {iniciais(nome)}
        </span>
        <span className="app-user__text">
          <span className="app-user__name">{nome}</span>
          <span className="app-user__role">{perfil}</span>
        </span>
        <span className="app-user__chevron" aria-hidden="true">
          <AppIcon name="chevron-down" size={16} />
        </span>
      </button>

      <MenuPopover
        open={aberto}
        anchor={ancora}
        onClose={() => setAberto(false)}
        ariaLabel="Menu do usuário"
        cabecalho={
          <>
            <span className="app-strong">{nome}</span>
            <span className="app-hint">{perfil}</span>
            {usuario?.email && (
              <span className="app-hint">{usuario.email}</span>
            )}
          </>
        }
        itens={[
          {
            key: 'perfil',
            label: 'Perfil',
            icone: <AppIcon name="user-circle" size={20} />,
            onSelect: () => navigate('/perfil'),
          },
          {
            key: 'senha',
            label: 'Alterar senha',
            icone: <AppIcon name="key" size={20} />,
            onSelect: () => navigate('/perfil/senha'),
          },
          {
            key: 'sair',
            label: 'Sair',
            icone: <AppIcon name="arrow-right-on-rectangle" size={20} />,
            separador: true,
            onSelect: () => sair.mutate(),
          },
        ]}
      />
    </>
  );
}
