import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './api/queryClient';
import { AvisosProvider } from './components/Avisos';
import { AppRoutes } from './routes';

/** O estoque vive em /estoque: as rotas internas (/itens, /entrada...) são relativas a esse prefixo. */
export const BASE_DO_ESTOQUE = '/estoque';

/** O CSS (design system + tema) é importado pelo layout de app/(estoque), não aqui. */
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AvisosProvider>
        <BrowserRouter basename={BASE_DO_ESTOQUE}>
          <AppRoutes />
        </BrowserRouter>
      </AvisosProvider>
    </QueryClientProvider>
  );
}
