import { Playback, RefetchKey } from 'ontime-types';

import { AutoStartService } from '../autoStart.service.js';

const deps = vi.hoisted(() => ({
  autoStart: { enabled: true, time: '09:00' },
  playback: 'stop' as Playback,
  playableEvents: ['event'] as string[],
  roll: vi.fn(),
  listener: null as null | ((change: { target: RefetchKey }) => void),
  logs: { info: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../classes/data-provider/DataProvider.js', () => ({
  getDataProvider: () => ({ getSettings: () => ({ autoStart: deps.autoStart }) }),
}));
vi.mock('../../../api-data/rundown/rundown.dao.js', () => ({
  getRundownMetadata: () => ({ playableEventOrder: deps.playableEvents }),
}));
vi.mock('../../../stores/runtimeState.js', () => ({
  getState: () => ({ timer: { playback: deps.playback } }),
}));
vi.mock('../../../api-data/logs/logs.service.js', () => deps.logs);
vi.mock('../../runtime-service/runtime.service.js', () => ({ runtimeService: { roll: deps.roll } }));
vi.mock('../../change-service/change.service.js', () => ({
  onChange: (listener: (change: { target: RefetchKey }) => void) => {
    deps.listener = listener;
    return () => {
      deps.listener = null;
    };
  },
}));

const at = (hours: number, minutes: number, seconds = 0) => new Date(2026, 0, 15, hours, minutes, seconds, 0).getTime();

describe('auto-start scheduler', () => {
  let service: AutoStartService;

  beforeEach(() => {
    vi.useFakeTimers();
    deps.autoStart = { enabled: true, time: '09:00' };
    deps.playback = Playback.Stop;
    deps.playableEvents = ['event'];
    deps.roll.mockClear();
    deps.logs.info.mockClear();
  });

  afterEach(() => {
    service?.shutdown();
    vi.useRealTimers();
  });

  test('rolls once at 09:00 and re-arms for the next day', () => {
    vi.setSystemTime(at(8, 59));
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(59_999);
    expect(deps.roll).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(deps.roll).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(24 * 60 * 60 * 1000 - 1);
    expect(deps.roll).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(deps.roll).toHaveBeenCalledTimes(2);
  });

  test('fires when the server starts exactly at 09:00', () => {
    vi.setSystemTime(at(9, 0));
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(1);
    expect(deps.roll).toHaveBeenCalledTimes(1);
  });

  test('does not catch up when the server starts after 09:00', () => {
    vi.setSystemTime(at(9, 0, 1));
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(23 * 60 * 60 * 1000 + 59 * 60 * 1000);
    expect(deps.roll).not.toHaveBeenCalled();

    vi.advanceTimersByTime(59_000);
    expect(deps.roll).toHaveBeenCalledTimes(1);
  });

  test('does nothing while playback is already running', () => {
    vi.setSystemTime(at(8, 59));
    deps.playback = Playback.Roll;
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(60_000);
    expect(deps.roll).not.toHaveBeenCalled();
    expect(deps.logs.info).toHaveBeenCalledWith(expect.anything(), 'Auto-start skipped', {
      reason: 'playback-active',
    });

    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(deps.roll).not.toHaveBeenCalled();
  });

  test('does not take over an armed event', () => {
    vi.setSystemTime(at(8, 59));
    deps.playback = Playback.Armed;
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(60_000);
    expect(deps.roll).not.toHaveBeenCalled();
    expect(deps.logs.info).toHaveBeenCalledWith(expect.anything(), 'Auto-start skipped', { reason: 'event-armed' });
  });

  test('does nothing when the rundown has no playable events', () => {
    vi.setSystemTime(at(8, 59));
    deps.playableEvents = [];
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(60_000);
    expect(deps.roll).not.toHaveBeenCalled();
    expect(deps.logs.info).toHaveBeenCalledWith(expect.anything(), 'Auto-start skipped', {
      reason: 'no-playable-events',
    });
  });

  test('does nothing when disabled', () => {
    vi.setSystemTime(at(8, 59));
    deps.autoStart = { enabled: false, time: '09:00' };
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(deps.roll).not.toHaveBeenCalled();
  });

  test('does not roll when a late timer wakes after the configured time', () => {
    vi.setSystemTime(at(8, 59));
    service = new AutoStartService();
    service.init();

    // the host slept through 09:00: the timer runs, but the wall clock says 11:00
    vi.setSystemTime(at(11, 0));
    vi.advanceTimersByTime(60_000);

    expect(deps.roll).not.toHaveBeenCalled();
    expect(deps.logs.info).toHaveBeenCalledWith(expect.anything(), 'Auto-start skipped', { reason: 'clock-mismatch' });
  });

  test('a settings change at the scheduled millisecond does not run twice in a day', () => {
    vi.setSystemTime(at(8, 59));
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(60_000);
    expect(deps.roll).toHaveBeenCalledTimes(1);

    deps.listener?.({ target: RefetchKey.Settings });
    vi.advanceTimersByTime(1_000);
    expect(deps.roll).toHaveBeenCalledTimes(1);
  });

  test('re-arms when the setting changes', () => {
    vi.setSystemTime(at(8, 59));
    deps.autoStart = { enabled: false, time: '09:00' };
    service = new AutoStartService();
    service.init();

    vi.advanceTimersByTime(30_000);
    deps.autoStart = { enabled: true, time: '09:00' };
    deps.listener?.({ target: RefetchKey.Settings });

    vi.advanceTimersByTime(30_000);
    expect(deps.roll).toHaveBeenCalledTimes(1);
  });
});
