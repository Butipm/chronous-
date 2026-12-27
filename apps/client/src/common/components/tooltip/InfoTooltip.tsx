import { IoInformationCircle } from 'react-icons/io5';

import { cx } from '../../utils/styleUtils';
import Tooltip from './Tooltip';

import style from './InfoTooltip.module.scss';

interface InfoTooltipProps {
  /** Text shown on hover or focus, explaining what the nearby feature does */
  text: string;
  /** Accessible name for the icon button */
  ariaLabel?: string;
  className?: string;
}

/** Small info icon that explains a feature on hover or focus */
export default function InfoTooltip({ text, ariaLabel = 'More information', className }: InfoTooltipProps) {
  return (
    <Tooltip
      text={text}
      render={<button type='button' aria-label={ariaLabel} className={cx([style.trigger, className])} />}
    >
      <IoInformationCircle aria-hidden='true' />
    </Tooltip>
  );
}
