import { useLocalStorage } from '@mantine/hooks';
import { Playback, TimerPhase } from 'ontime-types';
import { MILLIS_PER_HOUR, MILLIS_PER_MINUTE, parseUserTime } from 'ontime-utils';
import { useEffect, useState } from 'react';
import { IoAdd, IoRemove } from 'react-icons/io5';

import TimeInput from '../../../../common/components/input/time-input/TimeInput';
import { setPlayback, useSelectedEventId, useTimerProgress } from '../../../../common/hooks/useSocket';
import TapButton from '../tap-button/TapButton';
import { wouldFinishEvent } from './addTime.utils';
import AddTimeConfirmDialog from './AddTimeConfirmDialog';

import style from './AddTime.module.scss';

const QUICK_CHANGES = [
  { label: '−5 min', amount: -5 * MILLIS_PER_MINUTE },
  { label: '−1 min', amount: -1 * MILLIS_PER_MINUTE },
  { label: '+1 min', amount: MILLIS_PER_MINUTE },
  { label: '+5 min', amount: 5 * MILLIS_PER_MINUTE },
];

interface PendingRemoval {
  amount: number;
  eventId: string | null;
}

interface AddTimeProps {
  playback: Playback;
}

export default function AddTime(props: AddTimeProps) {
  const { playback } = props;
  const { current, phase } = useTimerProgress();
  const selectedEventId = useSelectedEventId();
  const [timeInMs, setTime] = useLocalStorage({ key: 'add-time', defaultValue: 300_000 }); // 5 minutes
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null);

  // a confirmation belongs to one event: changes while it is open discard it
  useEffect(() => {
    setPendingRemoval(null);
  }, [selectedEventId, playback]);

  const handleTimeChange = (_field: string, value: string) => {
    const newTimeInMs = parseUserTime(value);
    // cap add time to 1 hour
    setTime(Math.min(newTimeInMs, MILLIS_PER_HOUR));
  };

  // waiting to roll has no running timer yet, so adding time is not meaningful
  const canAddTime =
    (playback === Playback.Play || playback === Playback.Pause || playback === Playback.Roll) &&
    phase !== TimerPhase.Pending;
  const canAdjustTimer = canAddTime && current !== null;
  const doDisableCustomButtons = !canAdjustTimer || timeInMs === 0;

  const requestAddTime = (amount: number) => {
    if (wouldFinishEvent(current, amount)) {
      setPendingRemoval({ amount: Math.abs(amount), eventId: selectedEventId });
      return;
    }
    setPlayback.addTime(amount);
  };

  const handleAddTime = (direction: 'add' | 'remove') => {
    // API expects input in milliseconds
    requestAddTime(direction === 'add' ? timeInMs : -1 * timeInMs);
  };

  const confirmRemoval = () => {
    if (pendingRemoval !== null && pendingRemoval.eventId === selectedEventId) {
      setPlayback.addTime(-1 * pendingRemoval.amount);
    }
    setPendingRemoval(null);
  };

  return (
    <>
      <div className={style.addTime}>
        <TimeInput name='addtime' submitHandler={handleTimeChange} time={timeInMs} placeholder='Add time' />
        <div className={style.addButtons}>
          <TapButton
            onClick={() => handleAddTime('remove')}
            disabled={doDisableCustomButtons}
            className={style.tallButtons}
            aria-label='Remove custom time'
            title='Remove the custom time from the current event (carried to following events)'
          >
            <IoRemove />
          </TapButton>
          <TapButton
            onClick={() => handleAddTime('add')}
            disabled={doDisableCustomButtons}
            className={style.tallButtons}
            aria-label='Add custom time'
            title='Add the custom time to the current event (carried to following events)'
          >
            <IoAdd />
          </TapButton>
        </div>
        <div className={style.quickButtons}>
          {QUICK_CHANGES.map(({ label, amount }) => {
            const minutes = Math.abs(amount / MILLIS_PER_MINUTE);
            const action = amount > 0 ? 'Add' : 'Remove';
            return (
              <TapButton
                key={label}
                onClick={() => requestAddTime(amount)}
                disabled={!canAdjustTimer}
                className={style.quickButton}
                title={`${action} ${minutes} min ${amount > 0 ? 'to' : 'from'} the current event (carried to following events)`}
              >
                {label}
              </TapButton>
            );
          })}
        </div>
      </div>
      <AddTimeConfirmDialog
        removal={pendingRemoval?.amount ?? null}
        onCancel={() => setPendingRemoval(null)}
        onConfirm={confirmRemoval}
      />
    </>
  );
}
