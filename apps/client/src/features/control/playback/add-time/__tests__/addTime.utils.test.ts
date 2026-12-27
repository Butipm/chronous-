import { describe, expect, it } from 'vitest';

import { wouldFinishEvent } from '../addTime.utils';

describe('wouldFinishEvent()', () => {
  it('is true when removing more than the remaining time', () => {
    expect(wouldFinishEvent(60_000, -90_000)).toBe(true);
  });

  it('is false when removing up to the remaining time', () => {
    expect(wouldFinishEvent(60_000, -60_000)).toBe(false);
    expect(wouldFinishEvent(60_000, -30_000)).toBe(false);
  });

  it('is false when adding time or when no timer is loaded', () => {
    expect(wouldFinishEvent(60_000, 60_000)).toBe(false);
    expect(wouldFinishEvent(null, -60_000)).toBe(false);
  });

  it('is true when removing time from an overtime timer', () => {
    expect(wouldFinishEvent(-10_000, -1_000)).toBe(true);
  });
});
