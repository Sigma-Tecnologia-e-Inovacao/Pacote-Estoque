import logo from 'br-inova-design-system/assets/logo.png';

/**
 * Endereço do logo. No Next o import de imagem devolve um objeto (`{ src }`); no Vitest, uma
 * string. Este arquivo esconde a diferença para as telas.
 */
export const logoUrl: string = typeof logo === 'string' ? logo : (logo as { src: string }).src;
