/**
 * Scrolls to and focuses the first invalid field of a form (the ones the
 * design system marks with `aria-invalid="true"`). The error text of a field
 * is a `role="alert"`, so a screen reader announces it as it appears.
 */
export function focarPrimeiroInvalido(container: ParentNode | null): boolean {
  const campo = container?.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!campo) return false;
  campo.scrollIntoView?.({ block: 'center' });
  campo.focus({ preventScroll: true });
  return true;
}

/** Scrolls to a message (a server error near the button) and moves the focus to it. */
export function focarMensagem(elemento: HTMLElement | null): void {
  if (!elemento) return;
  elemento.scrollIntoView?.({ block: 'center' });
  elemento.focus({ preventScroll: true });
}
