/**
 * Slugs of the catalog (equipamento, categoria): lower case, no accents, letters and digits
 * separated by single hyphens. Port of `lib/slug.ts` of the old catalog, with a length limit
 * because the Oracle columns have one (`LAB_EST_ITEM.SLUG` 160, `LAB_EST_CATEGORIA.SLUG` 140).
 */
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const TAMANHO_SLUG_EQUIPAMENTO = 160;
export const TAMANHO_SLUG_CATEGORIA = 140;
/** `LAB_TV.SLUG`: also the name of the room of the TV in the live channel (ADR 0022). */
export const TAMANHO_SLUG_TV = 160;

/** Text -> slug, cut to `max` characters (no hyphen left at the ends). Empty text gives ''. */
export function gerarSlug(texto: string, max: number): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, max)
    .replace(/-$/, '');
}

export const slugValido = (slug: string, max: number): boolean =>
  slug.length > 0 && slug.length <= max && SLUG_REGEX.test(slug);

const LIMITE_DE_TENTATIVAS = 1000;

/**
 * A slug from `texto` that `existe` says is free: the base, then `base-2`, `base-3`...
 * (the suffix always fits in `max`: the base is cut). `padrao` is used when the text has
 * no letter or digit at all.
 */
export async function gerarSlugUnico(
  texto: string,
  existe: (slug: string) => Promise<boolean>,
  opcoes: { max: number; padrao: string },
): Promise<string> {
  const base = gerarSlug(texto, opcoes.max) || opcoes.padrao;
  if (!(await existe(base))) {
    return base;
  }
  for (let n = 2; n <= LIMITE_DE_TENTATIVAS; n += 1) {
    const sufixo = `-${n}`;
    const candidato =
      gerarSlug(base, opcoes.max - sufixo.length).replace(/-$/, '') + sufixo;
    if (!(await existe(candidato))) {
      return candidato;
    }
  }
  throw new Error('Não foi possível gerar um slug único');
}
