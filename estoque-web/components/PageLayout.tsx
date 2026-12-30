import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from 'br-inova-design-system';
import { useNavigate } from 'react-router-dom';

interface PageLayoutProps {
  children: ReactNode;
  /** Shows the "← Voltar para itens" link above the header. */
  backToItems?: boolean;
}

/**
 * Page frame shared by all screens: centered column with the spacing tokens
 * of the design system (see `.app-page` in `styles/index.css`).
 */
export function PageLayout({ children, backToItems = false }: PageLayoutProps) {
  const navigate = useNavigate();

  return (
    <main className="app-page">
      {backToItems && (
        <div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/itens')}>
            ← Voltar para itens
          </Button>
        </div>
      )}
      {children}
    </main>
  );
}

/** Text link to another screen, in the default link style of the page. */
export function TextLink({
  to,
  children,
}: {
  to: string;
  children: ReactNode;
}) {
  return (
    <Link className="app-link" to={to}>
      {children}
    </Link>
  );
}
