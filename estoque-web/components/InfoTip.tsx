import { useId } from 'react';
import { AppIcon } from './AppIcon';

interface Props {
  /** The explanation, short. Long texts of the page live here instead of under the title. */
  texto: string;
  /** Accessible name of the icon button. */
  rotulo?: string;
}

/**
 * An "i" icon that explains something on hover or keyboard focus. The text is
 * always in the page (read by screen readers through `aria-describedby`); only
 * the look is hidden until the icon is hovered or focused.
 */
export function InfoTip({ texto, rotulo = 'Mais informações' }: Props) {
  const id = useId();
  return (
    <span className="app-infotip">
      <button
        type="button"
        className="app-infotip__btn"
        aria-label={rotulo}
        aria-describedby={id}
      >
        <AppIcon name="information-circle" size={16} />
      </button>
      <span role="tooltip" id={id} className="app-infotip__tip">
        {texto}
      </span>
    </span>
  );
}
