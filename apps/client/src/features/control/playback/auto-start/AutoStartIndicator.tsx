import { millisToString, parseAutoStartTime } from 'ontime-utils';

import InfoTooltip from '../../../../common/components/tooltip/InfoTooltip';
import useSettings from '../../../../common/hooks-query/useSettings';
import { usePlaybackControl, useStartTimesOverview } from '../../../../common/hooks/useSocket';

import style from './AutoStartIndicator.module.scss';

/** Tells the operator that the daily auto-start is armed, and warns when the schedule will not line up with it */
export default function AutoStartIndicator() {
  const { data: settings } = useSettings();
  const { plannedStart } = useStartTimesOverview();
  const { numEvents } = usePlaybackControl();
  const { autoStart } = settings;

  if (!autoStart.enabled) {
    return null;
  }

  const autoStartTime = parseAutoStartTime(autoStart.time);
  // the runtime store starts at zeroed values until its first update arrives
  const isRuntimeUnloaded = numEvents === 0 && plannedStart === 0;
  const hasPlannedStart = plannedStart !== null;
  const isMismatch =
    !isRuntimeUnloaded && (autoStartTime === null || !hasPlannedStart || plannedStart !== autoStartTime);

  return (
    <div className={style.autoStart} data-testid='auto-start-indicator'>
      <span className={style.label}>
        Auto-start {autoStart.time}
        <InfoTooltip
          ariaLabel='About auto-start'
          text='Rolls the rundown once a day at this time when playback is stopped and there are playable events. The first event should start at this time.'
        />
      </span>
      {isMismatch && (
        <span className={style.warning} role='status'>
          {hasPlannedStart && plannedStart !== null
            ? `Warning: the first event starts at ${millisToString(plannedStart)}, not ${autoStart.time}`
            : `Warning: the rundown has no playable events to start at ${autoStart.time}`}
        </span>
      )}
    </div>
  );
}
