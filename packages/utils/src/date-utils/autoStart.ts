import { MILLIS_PER_HOUR, MILLIS_PER_MINUTE } from './conversionUtils.js';

const AUTO_START_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Whether a value is a 24 hour local time in HH:mm form */
export function isValidAutoStartTime(value: string): boolean {
  return AUTO_START_TIME.test(value);
}

/** Converts a HH:mm local time to milliseconds since midnight, or null when invalid */
export function parseAutoStartTime(value: string): number | null {
  const match = AUTO_START_TIME.exec(value);
  if (!match) return null;
  return Number(match[1]) * MILLIS_PER_HOUR + Number(match[2]) * MILLIS_PER_MINUTE;
}
