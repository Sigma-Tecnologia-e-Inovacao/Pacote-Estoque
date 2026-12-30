/**
 * The messages (toasts) live in the browser's top layer, the same one a modal
 * `<dialog>` uses, so a dialog can never cover them. Between two elements of the
 * top layer the one shown last is on top: calling this after opening a dialog
 * (or after a message appears) puts the messages in front again. A no-op where
 * the Popover API does not exist.
 */
export function trazerAvisosParaFrente(): void {
  const regiao = document.querySelector<HTMLElement>('.app-toasts');
  if (!regiao || typeof regiao.showPopover !== 'function') return;
  try {
    regiao.setAttribute('popover', 'manual');
    if (regiao.matches(':popover-open')) regiao.hidePopover();
    regiao.showPopover();
  } catch {
    // Not attached yet or already in the wanted state: nothing to do.
  }
}
