import { useEffect, useMemo, useState } from 'react';
import type { MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, PageHeader } from 'br-inova-design-system';
import { PageLayout } from '../../components/PageLayout';
import manualHtml from './manual-html';

interface EntradaDoIndice {
  id: string;
  titulo: string;
  nivel: 1 | 2 | 3;
}

/** The headings (`h1`-`h3` with an `id`) of the manual, in order: the index is built from them. */
function lerIndice(html: string): EntradaDoIndice[] {
  const entradas: EntradaDoIndice[] = [];
  for (const m of html.matchAll(/<h([123]) id="([^"]+)">(.*?)<\/h\1>/g)) {
    entradas.push({
      nivel: Number(m[1]) as 1 | 2 | 3,
      id: m[2],
      titulo: m[3].replace(/<[^>]+>/g, '').trim(),
    });
  }
  return entradas;
}

/**
 * "Ajuda": the user manual inside the app. The content is `manual.html` (the
 * Word manual converted, with its images in `public/manual/img/`); the index
 * on the side jumps to each section and follows the reading position.
 */
export function Manual() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const indice = useMemo(() => lerIndice(manualHtml), []);
  const [atual, setAtual] = useState<string | null>(null);

  // Opening `/ajuda#secao` (or a click on the index) scrolls to the section.
  useEffect(() => {
    const id = decodeURIComponent(hash.replace(/^#/, ''));
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, [hash]);

  // The index highlights the section being read.
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function') return;
    const observador = new IntersectionObserver(
      registros => {
        const visivel = registros.find(r => r.isIntersecting);
        if (visivel) setAtual(visivel.target.id);
      },
      { rootMargin: '-80px 0px -70% 0px' },
    );
    for (const { id } of indice) {
      const el = document.getElementById(id);
      if (el) observador.observe(el);
    }
    return () => observador.disconnect();
  }, [indice]);

  const irPara = (evento: MouseEvent<HTMLAnchorElement>, id: string) => {
    evento.preventDefault();
    navigate({ hash: `#${id}` });
  };

  return (
    <PageLayout>
      <PageHeader
        title="Ajuda"
        description="Manual do usuário: clique em um item do índice para ir direto à seção."
        actions={
          // The browser prints this page (or saves it as a PDF) with the print styles of
          // `styles/index.css`: only the manual, without the menu and the index.
          <Button
            variant="secondary"
            className="manual__imprimir"
            onClick={() => window.print()}
          >
            Imprimir ou salvar em PDF
          </Button>
        }
      />
      <div className="manual">
        <nav className="manual__indice" aria-label="Índice do manual">
          <ol>
            {indice.map(entrada => (
              <li
                key={entrada.id}
                className={`manual__item manual__item--n${entrada.nivel}`}
              >
                <a
                  href={`#${entrada.id}`}
                  aria-current={atual === entrada.id ? 'location' : undefined}
                  onClick={evento => irPara(evento, entrada.id)}
                >
                  {entrada.titulo}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <article
          className="manual__conteudo"
          // Trusted: a file of this repository (converted from the Word manual), not user input.
          dangerouslySetInnerHTML={{ __html: manualHtml }}
        />
      </div>
    </PageLayout>
  );
}
