import type { TimeFormat } from './TimeFormat.type.js';

export type AutoStartSettings = {
  /** Whether the scheduler arms Roll at the configured local time each day */
  enabled: boolean;
  /** Local time of day on the host machine, in 24 hour HH:mm form */
  time: string;
};

export type TimerFeedSettings = {
  /** Saved address for the shared timer feed. Kept when sharing is turned off */
  url: string | null;
  /** Whether the saved address is currently shared to every connected screen */
  enabled: boolean;
};

export type Settings = {
  version: string;
  editorKey: null | string;
  operatorKey: null | string;
  timeFormat: TimeFormat;
  language: string;
  /**
   * Custom names for the aux timers, in order (index 0 is aux timer 1).
   * An empty string means the timer is unnamed and consumers show the default label
   */
  auxTimerNames: [string, string, string];
  timerFeed: TimerFeedSettings;
  autoStart: AutoStartSettings;
};
