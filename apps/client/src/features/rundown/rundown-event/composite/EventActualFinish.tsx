import { TimerPhase } from 'ontime-types';
import { dayInMs, isPlaybackActive, millisToString } from 'ontime-utils';

import Tooltip from '../../../../common/components/tooltip/Tooltip';
import useReport from '../../../../common/hooks-query/useReport';
import { useAutoTickingClock } from '../../../../common/hooks/useAutoTickingClock';
import { useTimer } from '../../../../common/hooks/useSocket';
import { cx } from '../../../../common/utils/styleUtils';

import style from './EventActualFinish.module.scss';

interface EventActualFinishProps {
  id: string;
  loaded: boolean;
  isPast: boolean;
}

function normaliseClock(value: number): number {
  return ((value % dayInMs) + dayInMs) % dayInMs;
}

/**
 * Shows when the event actually finishes: live for the running event (from the
 * real start and remaining time, tracking the clock once over time) and the
 * recorded finish time for events that have already stopped.
 */
export default function EventActualFinish({ id, loaded, isPast }: EventActualFinishProps) {
  const timer = useTimer();
  const clock = useAutoTickingClock();
  const { data: report } = useReport();

  const isLive =
    loaded && isPlaybackActive(timer.playback) && timer.phase !== TimerPhase.Pending && timer.current !== null;
  const isOvertime = isLive && timer.current !== null && timer.current <= 0;
  let liveFinish: number | null = null;
  if (isLive && timer.current !== null) {
    if (timer.current <= 0) {
      // over time: if the operator stops now, this is the actual finish time
      liveFinish = clock;
    } else if (timer.expectedFinish !== null) {
      liveFinish = timer.expectedFinish;
    } else {
      liveFinish = clock + timer.current;
    }
  }
  const reportedEnd = isPast ? (report[id]?.endedAt ?? null) : null;
  const finishTime =
    liveFinish !== null ? normaliseClock(liveFinish) : reportedEnd !== null ? normaliseClock(reportedEnd) : null;

  if (finishTime === null) {
    return null;
  }

  const tooltip = isLive
    ? isOvertime
      ? 'Event is over time - showing the current clock as the actual finish time'
      : 'Live actual finish time based on the real start and remaining time'
    : 'Time the event actually finished';

  return (
    <Tooltip
      text={tooltip}
      render={<span />}
      className={cx([style.actualFinish, isOvertime && style.overtime])}
      data-testid='event-actual-finish'
    >
      <span className={style.label}>Actual finish</span>
      <span>{millisToString(Math.floor(finishTime / 1000) * 1000)}</span>
    </Tooltip>
  );
}
