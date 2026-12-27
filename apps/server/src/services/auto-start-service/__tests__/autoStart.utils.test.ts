import { Playback } from 'ontime-types';

import { decideAutoStart, getNextAutoStart, isAutoStartDue } from '../autoStart.utils.js';

/** local time, so the tests do not depend on the machine timezone */
const localTime = (hours: number, minutes: number, seconds = 0) =>
  new Date(2026, 0, 15, hours, minutes, seconds, 0).getTime();

describe('getNextAutoStart()', () => {
  it('waits for today when started before the configured time', () => {
    expect(getNextAutoStart(localTime(8, 59), '09:00')).toStrictEqual({
      at: localTime(9, 0),
      delay: 60_000,
    });
  });

  it('fires straight away when started at the configured time', () => {
    expect(getNextAutoStart(localTime(9, 0), '09:00')).toStrictEqual({
      at: localTime(9, 0),
      delay: 0,
    });
  });

  it('does not catch up today when started after the configured time', () => {
    const now = localTime(9, 0, 1);
    const next = new Date(localTime(9, 0));
    next.setDate(next.getDate() + 1);
    expect(getNextAutoStart(now, '09:00')).toStrictEqual({
      at: next.getTime(),
      delay: next.getTime() - now,
    });
  });

  it('uses the configured time of day', () => {
    expect(getNextAutoStart(localTime(13, 0), '14:30')).toStrictEqual({
      at: localTime(14, 30),
      delay: 90 * 60_000,
    });
  });

  it('skips today when re-arming after the exact occurrence has fired', () => {
    const now = localTime(9, 0);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    expect(getNextAutoStart(now, '09:00', false)).toStrictEqual({
      at: tomorrow.getTime(),
      delay: tomorrow.getTime() - now,
    });
  });

  it('returns null for an invalid time', () => {
    expect(getNextAutoStart(localTime(8, 0), '9:00')).toBeNull();
  });
});

describe('isAutoStartDue()', () => {
  it('is true from the configured time until shortly after', () => {
    expect(isAutoStartDue(localTime(9, 0), '09:00')).toBe(true);
    expect(isAutoStartDue(localTime(9, 0, 30), '09:00')).toBe(true);
  });

  it('is false before the time or when a late timer wakes well after it', () => {
    expect(isAutoStartDue(localTime(8, 59, 59), '09:00')).toBe(false);
    expect(isAutoStartDue(localTime(11, 0), '09:00')).toBe(false);
  });

  it('is false for an invalid configured time', () => {
    expect(isAutoStartDue(localTime(9, 0), '09:00:00')).toBe(false);
  });
});

describe('decideAutoStart()', () => {
  it('rolls when playback is stopped and there are playable events', () => {
    expect(decideAutoStart({ playback: Playback.Stop, numPlayableEvents: 2 })).toBe('start');
  });

  it.each([Playback.Play, Playback.Pause, Playback.Roll])('does nothing while playback is active (%s)', (playback) => {
    expect(decideAutoStart({ playback, numPlayableEvents: 2 })).toBe('skip-playback-active');
  });

  it('does not take over an armed event', () => {
    expect(decideAutoStart({ playback: Playback.Armed, numPlayableEvents: 2 })).toBe('skip-event-armed');
  });

  it('does nothing when the rundown has no playable events', () => {
    expect(decideAutoStart({ playback: Playback.Stop, numPlayableEvents: 0 })).toBe('skip-no-playable-events');
  });
});
