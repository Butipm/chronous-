import { describe, expect, it } from 'vitest';

import { isValidAutoStartTime, parseAutoStartTime } from './autoStart';

describe('auto-start time', () => {
  it('accepts 24 hour HH:mm times', () => {
    expect(isValidAutoStartTime('00:00')).toBe(true);
    expect(isValidAutoStartTime('09:00')).toBe(true);
    expect(isValidAutoStartTime('23:59')).toBe(true);
  });

  it('rejects other formats', () => {
    expect(isValidAutoStartTime('9:00')).toBe(false);
    expect(isValidAutoStartTime('24:00')).toBe(false);
    expect(isValidAutoStartTime('09:60')).toBe(false);
    expect(isValidAutoStartTime('09:00:00')).toBe(false);
    expect(isValidAutoStartTime('')).toBe(false);
  });

  it('parses to milliseconds since midnight', () => {
    expect(parseAutoStartTime('09:00')).toBe(9 * 3_600_000);
    expect(parseAutoStartTime('00:15')).toBe(15 * 60_000);
    expect(parseAutoStartTime('9:00')).toBeNull();
  });
});
