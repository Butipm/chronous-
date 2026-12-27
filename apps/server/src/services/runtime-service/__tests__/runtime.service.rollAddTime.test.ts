import { EndAction, Playback, type PlayableEvent, TimerPhase } from 'ontime-types';
import { MILLIS_PER_MINUTE } from 'ontime-utils';

import { makeOntimeEvent, makeRundown } from '../../../api-data/rundown/__mocks__/rundown.mocks.js';
import { getCurrentRundown } from '../../../api-data/rundown/rundown.dao.js';
import { initRundown } from '../../../api-data/rundown/rundown.service.js';
import { timerConfig } from '../../../setup/config.js';
import * as runtimeState from '../../../stores/runtimeState.js';
import { runtimeService } from '../runtime.service.js';

vi.useFakeTimers();
vi.setSystemTime('jan 1 00:00:05');

vi.mock('../../../classes/data-provider/DataProvider.js', () => ({
  getDataProvider: () => ({
    setCustomFields: <T>(newData: T) => newData,
    setRundown: <T>(newData: T) => newData,
  }),
}));
vi.mock('../../restore-service/restore.service.js', () => ({
  restoreService: { save: vi.fn(() => Promise.resolve()), load: vi.fn(), clear: vi.fn() },
}));
vi.mock('../../../api-data/automation/automation.service.js', () => ({ triggerAutomations: vi.fn() }));
vi.mock('../../../api-data/report/report.service.js', () => ({ triggerReportEntry: vi.fn() }));

const interval = timerConfig.updateRate;

function event(id: string, timeStart: number, timeEnd: number): PlayableEvent {
  const duration = (timeEnd - timeStart + 86_400_000) % 86_400_000;
  return makeOntimeEvent({
    id,
    cue: id,
    timeStart,
    timeEnd,
    duration,
    endAction: EndAction.None,
  }) as PlayableEvent;
}

async function loadRundown(...events: PlayableEvent[]) {
  const entries = Object.fromEntries(events.map((entry) => [entry.id, entry]));
  await initRundown(makeRundown({ entries, order: events.map((entry) => entry.id) }), {});
  vi.advanceTimersByTime(0);
}

describe('runtime service roll with added time', () => {
  beforeAll(() => {
    runtimeService.init(null);
  });

  afterAll(() => {
    runtimeService.shutdown();
    vi.useRealTimers();
  });

  afterEach(() => {
    runtimeService.stop();
  });

  it('carries added time into the following event', async () => {
    vi.setSystemTime('jan 1 00:00:05');
    await loadRundown(event('first', 0, 30_000), event('second', 30_000, 60_000));

    runtimeService.roll();
    expect(runtimeState.getState()).toMatchObject({
      eventNow: { id: 'first' },
      timer: { playback: Playback.Roll, current: 25_000 },
    });

    runtimeService.addTime(MILLIS_PER_MINUTE);
    // the added time is written into the schedule from the running event onwards
    expect(runtimeState.getState().offset.absolute).toBe(0);
    expect(runtimeState.getState().timer.addedTime).toBe(0);
    expect(runtimeState.getState().timer.expectedFinish).toBe(90_000);
    const aligned = getCurrentRundown();
    expect(aligned.entries.first).toMatchObject({ timeStart: 0, timeEnd: 90_000, duration: 90_000 });
    expect(aligned.entries.second).toMatchObject({ timeStart: 90_000, timeEnd: 120_000, duration: 30_000 });

    // the delayed first event ends at 00:01:30 and the second starts at its shifted time
    vi.advanceTimersByTime(85_000 + interval);
    const state = runtimeState.getState();
    expect(state.eventNow?.id).toBe('second');
    expect(state.timer.playback).toBe(Playback.Roll);
    expect(state.timer.startedAt).toBe(90_000);
    expect(state.timer.duration).toBe(30_000);
    expect(state.offset.absolute).toBe(0);
    // the second event runs its full duration, shifted a minute later than planned
    expect(state.timer.current).toBeGreaterThan(30_000 - 2 * interval);
    expect(state.timer.current).toBeLessThanOrEqual(30_000 + interval);
    expect(state.timer.expectedFinish).toBe(120_000);
    expect(state.offset.expectedRundownEnd).toBe(120_000);
  });

  it('shows the shifted countdown while the following event runs', async () => {
    vi.setSystemTime('jan 1 00:00:05');
    await loadRundown(event('first', 0, 30_000), event('second', 30_000, 60_000));

    runtimeService.roll();
    runtimeService.addTime(MILLIS_PER_MINUTE);
    vi.advanceTimersByTime(85_000 + 10_000);

    const state = runtimeState.getState();
    expect(state.eventNow?.id).toBe('second');
    expect(state.timer.current).toBeGreaterThanOrEqual(20_000 - 2 * interval);
    expect(state.timer.current).toBeLessThanOrEqual(20_000 + interval);
  });

  it('carries added time across midnight into the following event', async () => {
    vi.setSystemTime('jan 1 23:59:50');
    const first = event('first', 23 * 3_600_000 + 59 * 60_000 + 40_000, 10_000); // 23:59:40 to 00:00:10
    const second = event('second', 10_000, 40_000); // 00:00:10 to 00:00:40
    await loadRundown(first, second);

    runtimeService.roll();
    expect(runtimeState.getState()).toMatchObject({
      eventNow: { id: 'first' },
      timer: { playback: Playback.Roll, current: 20_000 },
    });

    runtimeService.addTime(MILLIS_PER_MINUTE);
    expect(runtimeState.getState().timer.expectedFinish).toBe(70_000); // 00:01:10
    expect(runtimeState.getState().timer.addedTime).toBe(0);
    const adjusted = getCurrentRundown();
    expect(adjusted.entries.first).toMatchObject({ timeStart: 86_380_000, timeEnd: 70_000, duration: 90_000 });
    expect(adjusted.entries.second).toMatchObject({ timeStart: 70_000, timeEnd: 100_000, duration: 30_000 });

    // the delayed first event ends at 00:01:10 and the second starts then
    vi.advanceTimersByTime(80_000 + interval);
    const state = runtimeState.getState();
    expect(state.eventNow?.id).toBe('second');
    expect(state.timer.playback).toBe(Playback.Roll);
    expect(state.timer.startedAt).toBe(70_000); // 00:01:10
    expect(state.timer.expectedFinish).toBe(100_000); // 00:01:40
    expect(state.offset.absolute).toBe(0);
    expect(state.offset.expectedRundownEnd).toBe(100_000);
    expect(state.timer.current).toBeGreaterThan(30_000 - 2 * interval);
    expect(state.timer.current).toBeLessThanOrEqual(30_000 + interval);
  });

  it('ignores add time while waiting to roll', async () => {
    vi.setSystemTime('jan 1 00:00:00');
    await loadRundown(event('first', 30_000, 60_000), event('second', 60_000, 90_000));

    runtimeService.roll();
    const before = runtimeState.getState();
    expect(before.timer.phase).toBe(TimerPhase.Pending);
    expect(before.timer.secondaryTimer).toBeGreaterThan(30_000 - 2 * interval);

    runtimeService.addTime(MILLIS_PER_MINUTE);

    const after = runtimeState.getState();
    expect(after.timer.current).toBe(30_000);
    expect(after.timer.secondaryTimer).toBeGreaterThan(30_000 - 2 * interval);
    expect(after.offset.absolute).toBe(0);

    // the pending wait still ends when the first event is due
    vi.advanceTimersByTime(30_000 + interval);
    const started = runtimeState.getState();
    expect(started.eventNow?.id).toBe('first');
    expect(started.timer.phase).not.toBe(TimerPhase.Pending);
    expect(started.timer.current).toBeGreaterThan(30_000 - 2 * interval);
  });

  it('keeps the gap after added time when waiting to roll into the next event', async () => {
    vi.setSystemTime('jan 1 00:00:05');
    // the second event keeps a 10s gap after the first: due at 00:01:40 once the first is a minute late
    await loadRundown(event('first', 0, 30_000), event('second', 40_000, 70_000));

    runtimeService.roll();
    runtimeService.addTime(MILLIS_PER_MINUTE);

    vi.advanceTimersByTime(85_000 + 3_000);
    let state = runtimeState.getState();
    expect(state.eventNow?.id).toBe('second');
    expect(state.timer.playback).toBe(Playback.Roll);
    expect(state.timer.phase).toBe(TimerPhase.Pending);
    expect(state.timer.secondaryTimer).toBeGreaterThan(7_000 - 2 * interval);
    expect(state.timer.secondaryTimer).toBeLessThanOrEqual(7_000 + interval);

    vi.advanceTimersByTime(10_000);
    state = runtimeState.getState();
    expect(state.eventNow?.id).toBe('second');
    expect(state.timer.phase).not.toBe(TimerPhase.Pending);
    expect(state.timer.startedAt).toBe(100_000); // 00:01:40
    expect(state.timer.current).toBeGreaterThan(27_000 - 3 * interval);
    expect(state.timer.current).toBeLessThanOrEqual(27_000 + interval);
  });
});
