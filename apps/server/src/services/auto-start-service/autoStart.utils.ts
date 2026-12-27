import { Playback } from 'ontime-types';
import { MILLIS_PER_HOUR, MILLIS_PER_MINUTE, isPlaybackActive, parseAutoStartTime } from 'ontime-utils';

export type AutoStartDecision = 'start' | 'skip-playback-active' | 'skip-event-armed' | 'skip-no-playable-events';

export type AutoStartSchedule = { at: number; delay: number };

/**
 * Finds the next local occurrence of the configured time
 * `includeNow` lets a server started exactly at the time fire, while the daily re-arm skips the spent occurrence
 */
export function getNextAutoStart(nowMs: number, time: string, includeNow = true): AutoStartSchedule | null {
  const timeOfDay = parseAutoStartTime(time);
  if (timeOfDay === null) return null;

  const hours = Math.floor(timeOfDay / MILLIS_PER_HOUR);
  const minutes = Math.floor((timeOfDay % MILLIS_PER_HOUR) / MILLIS_PER_MINUTE);
  const now = new Date(nowMs);
  const year = now.getFullYear();
  const month = now.getMonth();
  const date = now.getDate();

  let occurrence = new Date(year, month, date, hours, minutes, 0, 0).getTime();
  if (occurrence < nowMs || (!includeNow && occurrence === nowMs)) {
    occurrence = new Date(year, month, date + 1, hours, minutes, 0, 0).getTime();
  }

  return { at: occurrence, delay: occurrence - nowMs };
}

/**
 * Whether the wall clock is still at the configured time
 * A timer that wakes late (eg the host slept through the time) must not roll hours after the schedule
 */
export function isAutoStartDue(nowMs: number, time: string, windowMs = 60_000): boolean {
  const target = parseAutoStartTime(time);
  if (target === null) return false;

  const now = new Date(nowMs);
  const nowOfDay =
    now.getHours() * MILLIS_PER_HOUR +
    now.getMinutes() * MILLIS_PER_MINUTE +
    now.getSeconds() * 1_000 +
    now.getMilliseconds();
  const elapsed = nowOfDay - target;
  return elapsed >= 0 && elapsed <= windowMs;
}

/** Decides whether an occurrence should roll, and why not when it should not */
export function decideAutoStart(state: { playback: Playback; numPlayableEvents: number }): AutoStartDecision {
  if (isPlaybackActive(state.playback)) return 'skip-playback-active';
  if (state.playback === Playback.Armed) return 'skip-event-armed';
  if (state.numPlayableEvents === 0) return 'skip-no-playable-events';
  return 'start';
}
