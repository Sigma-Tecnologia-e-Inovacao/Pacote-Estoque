import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * "Cancelar" / "Voltar": goes back to the screen the user came from (with its
 * filters and page, since that is the history entry itself). When the screen
 * was opened directly (no previous entry inside the app), goes to `alternativa`.
 */
export function useVoltar(alternativa = '/itens') {
  const navigate = useNavigate();
  const { key } = useLocation();
  return useCallback(() => {
    // `default` is the key of the first entry of the session: nothing to go back to.
    if (key !== 'default') {
      navigate(-1);
    } else {
      navigate(alternativa);
    }
  }, [key, navigate, alternativa]);
}
