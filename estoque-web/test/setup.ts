import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { reiniciarNotificacoesLidas } from '../lib/notificacoes';

afterEach(() => {
  cleanup();
  // useUsuario remembers the last name in localStorage; start every test clean.
  window.localStorage.clear();
  reiniciarNotificacoesLidas();
});
