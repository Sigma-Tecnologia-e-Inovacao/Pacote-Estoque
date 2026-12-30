import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'br-inova-design-system';
import {
  LIMITE_IMAGEM_MB,
  LIMITE_MANUAL_MB,
  validarImagem,
  validarManual,
} from '../api/arquivos';
import { AppIcon } from './AppIcon';

/**
 * What the form will do with the file when it is saved: send a new one
 * (`File`), remove the current one (`'remover'`) or leave it as it is (`null`).
 */
export type AcaoArquivo = File | 'remover' | null;

interface Props {
  tipo: 'imagem' | 'manual';
  /** The file the item has now (its picture address for an image, and its name). */
  atual: { url: string; nome: string } | null;
  acao: AcaoArquivo;
  onChange: (acao: AcaoArquivo) => void;
  disabled?: boolean;
}

const TEXTOS = {
  imagem: {
    titulo: 'Imagem',
    escolher: 'Escolher imagem',
    trocar: 'Trocar imagem',
    remover: 'Remover imagem',
    aceita: 'image/jpeg,image/png,image/webp',
    dica: `JPG, PNG ou WebP, até ${LIMITE_IMAGEM_MB} MB.`,
    validar: validarImagem,
  },
  manual: {
    titulo: 'Manual (PDF)',
    escolher: 'Escolher PDF',
    trocar: 'Trocar PDF',
    remover: 'Remover PDF',
    aceita: 'application/pdf',
    dica: `Somente PDF, até ${LIMITE_MANUAL_MB} MB.`,
    validar: validarManual,
  },
} as const;

/**
 * Upload field of the item form for the image or the manual: choose, replace
 * and remove, with a preview of the picture. The type and size are checked
 * here before anything is sent (and again by the server, by the file's
 * content); a refused file is explained and not selected.
 */
export function ArquivoField({ tipo, atual, acao, onChange, disabled }: Props) {
  const textos = TEXTOS[tipo];
  const entrada = useRef<HTMLInputElement>(null);
  const [recusa, setRecusa] = useState<string | null>(null);

  const novo = acao instanceof File ? acao : null;
  const removendo = acao === 'remover';
  const previa = useMemo(
    () => (novo && tipo === 'imagem' ? URL.createObjectURL(novo) : null),
    [novo, tipo],
  );
  useEffect(
    () => () => {
      if (previa) URL.revokeObjectURL(previa);
    },
    [previa],
  );

  const mostrando = novo
    ? { nome: novo.name, url: previa }
    : !removendo && atual
      ? { nome: atual.nome, url: tipo === 'imagem' ? atual.url : null }
      : null;

  const escolher = (arquivo: File | undefined) => {
    if (!arquivo) return;
    const erro = textos.validar(arquivo);
    setRecusa(erro);
    if (!erro) {
      onChange(arquivo);
    } else if (acao instanceof File) {
      // A refused file is never pending: only the error is shown.
      onChange(null);
    }
    // Lets the same file be chosen again after a refusal.
    if (entrada.current) entrada.current.value = '';
  };

  return (
    <div className="app-file">
      <span className="app-file__title">{textos.titulo}</span>
      <div className="app-file__body">
        {tipo === 'imagem' && (
          <span className="app-thumb app-thumb--lg app-thumb--vazia">
            {mostrando?.url ? (
              <img
                className="app-file__preview"
                src={mostrando.url}
                alt="Pré-visualização da imagem"
              />
            ) : (
              <AppIcon name="cube" size={40} />
            )}
          </span>
        )}
        <div className="app-stack-1">
          {mostrando ? (
            <span className="app-strong">{mostrando.nome}</span>
          ) : removendo ? (
            <span className="app-missing">Será removido ao salvar.</span>
          ) : (
            <span className="app-missing">Nenhum arquivo.</span>
          )}
          {novo && <span className="app-hint">Será enviado ao salvar.</span>}
          <span className="app-hint">{textos.dica}</span>
          <input
            ref={entrada}
            type="file"
            hidden
            accept={textos.aceita}
            aria-label={`Arquivo: ${textos.titulo}`}
            onChange={event => escolher(event.target.files?.[0])}
          />
          <span className="app-row">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => entrada.current?.click()}
            >
              {mostrando ? textos.trocar : textos.escolher}
            </Button>
            {(mostrando || novo) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => {
                  setRecusa(null);
                  onChange(atual ? 'remover' : null);
                }}
              >
                {textos.remover}
              </Button>
            )}
            {removendo && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => onChange(null)}
              >
                Desfazer
              </Button>
            )}
          </span>
          {recusa && (
            <span className="app-error" role="alert">
              {recusa}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
