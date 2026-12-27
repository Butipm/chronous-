import { EndAction, OntimeEvent, Playback, TimeStrategy } from 'ontime-types';
import { MILLIS_PER_MINUTE } from 'ontime-utils';

import { makeOntimeEvent, makeRundown } from '../../../api-data/rundown/__mocks__/rundown.mocks.js';
import { getCurrentRundown } from '../../../api-data/rundown/rundown.dao.js';
import { initRundown } from '../../../api-data/rundown/rundown.service.js';
import * as runtimeState from '../../../stores/runtimeState.js';
import { runtimeService } from '../runtime.service.js';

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

const MINUTE = MILLIS_PER_MINUTE;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const at = (hours: number, minutes = 0) => hours * HOUR + minutes * MINUTE;

function makeEvent(id: string, timeStart: number, duration: number, overrides: Partial<OntimeEvent> = {}): OntimeEvent {
  return makeOntimeEvent({
    id,
    cue: id,
    title: id,
    timeStart,
    duration,
    timeEnd: (timeStart + duration) % DAY,
    timeStrategy: TimeStrategy.LockDuration,
    linkStart: false,
    skip: false,
    parent: null,
    endAction: EndAction.None,
    ...overrides,
  });
}

function eventInRundown(id: string): OntimeEvent {
  return getCurrentRundown().entries[id] as OntimeEvent;
}

async function loadRundown(...events: OntimeEvent[]) {
  const entries = Object.fromEntries(events.map((entry) => [entry.id, entry]));
  await initRundown(makeRundown({ entries, order: events.map((entry) => entry.id) }), {});
  vi.advanceTimersByTime(0);
}

describe('runtime service add time updates the schedule', () => {
  beforeAll(() => {
    vi.useFakeTimers();
    runtimeService.init(null);
  });

  afterAll(() => {
    runtimeService.shutdown();
    vi.useRealTimers();
  });

  afterEach(() => {
    runtimeService.stop();
  });

  it('changes the running event end and shifts following events, leaving earlier events alone', async () => {
    vi.setSystemTime('jan 1 10:00:00');
    await loadRundown(
      makeEvent('earlier', at(9), 30 * MINUTE),
      makeEvent('first', at(9, 30), 35 * MINUTE),
      makeEvent('second', at(10, 5), 10 * MINUTE, { linkStart: true }),
      makeEvent('third', at(10, 30), 10 * MINUTE),
    );
    expect(runtimeService.startById('first')).toBe(true);
    expect(eventInRundown('first')).toMatchObject({ timeStart: at(10), timeEnd: at(10, 35), duration: 35 * MINUTE });
    expect(eventInRundown('second')).toMatchObject({ timeStart: at(10, 35), timeEnd: at(10, 45) });
    expect(eventInRundown('third')).toMatchObject({ timeStart: at(10, 45), timeEnd: at(10, 55) });

    for (let i = 0; i < 6; i++) {
      runtimeService.addTime(-5 * MINUTE);
    }
    for (let i = 0; i < 4; i++) {
      runtimeService.addTime(-MINUTE);
    }

    expect(eventInRundown('earlier')).toMatchObject({ timeStart: at(9), timeEnd: at(9, 30) });
    expect(eventInRundown('first')).toMatchObject({
      timeStart: at(10),
      timeEnd: at(10, 1),
      duration: MINUTE,
    });
    expect(eventInRundown('second')).toMatchObject({
      timeStart: at(10, 1),
      timeEnd: at(10, 11),
      duration: 10 * MINUTE,
    });
    expect(eventInRundown('third')).toMatchObject({
      timeStart: at(10, 11),
      timeEnd: at(10, 21),
      duration: 10 * MINUTE,
    });

    const state = runtimeState.getState();
    expect(state.timer.playback).toBe(Playback.Play);
    expect(state.timer.startedAt).toBe(at(10));
    expect(state.timer.current).toBe(MINUTE);
    expect(state.timer.addedTime).toBe(0);
    expect(state.timer.expectedFinish).toBe(at(10, 1));
    expect(state.offset.absolute).toBe(0);
  });

  it('updates unlinked and linked events after the running event', async () => {
    vi.setSystemTime('jan 1 10:00:00');
    await loadRundown(
      makeEvent('first', at(10), 35 * MINUTE),
      makeEvent('second', at(10, 40), 10 * MINUTE),
      makeEvent('third', at(10, 50), 10 * HOUR, { linkStart: true }),
      makeEvent('fourth', at(20, 50), 10 * MINUTE, { linkStart: true }),
    );
    expect(runtimeService.startById('first')).toBe(true);

    runtimeService.addTime(-16 * MINUTE);

    expect(eventInRundown('first')).toMatchObject({ timeStart: at(10), timeEnd: at(10, 19), duration: 19 * MINUTE });
    expect(eventInRundown('second')).toMatchObject({ timeStart: at(10, 19), timeEnd: at(10, 29) });
    expect(eventInRundown('third')).toMatchObject({ timeStart: at(10, 29), timeEnd: at(20, 29), duration: 10 * HOUR });
    expect(eventInRundown('fourth')).toMatchObject({ timeStart: at(20, 29), timeEnd: at(20, 39) });
  });

  it('updates a linked chain that crosses midnight', async () => {
    vi.setSystemTime('jan 1 17:45:00');
    await loadRundown(
      makeEvent('first', at(17, 45), 35 * MINUTE),
      makeEvent('second', at(17, 46), 10 * MINUTE),
      makeEvent('third', at(17, 56), 10 * HOUR, { linkStart: true }),
      makeEvent('fourth', at(3, 56), 10 * MINUTE, { linkStart: true }),
    );
    expect(runtimeService.startById('first')).toBe(true);

    runtimeService.addTime(-16 * MINUTE);

    expect(eventInRundown('first')).toMatchObject({
      timeStart: at(17, 45),
      timeEnd: at(18, 4),
      duration: 19 * MINUTE,
    });
    expect(eventInRundown('second')).toMatchObject({ timeStart: at(18, 4), timeEnd: at(18, 14) });
    expect(eventInRundown('third')).toMatchObject({
      timeStart: at(18, 14),
      timeEnd: at(4, 14),
      duration: 10 * HOUR,
    });
    expect(eventInRundown('fourth')).toMatchObject({ timeStart: at(4, 14), timeEnd: at(4, 24) });
  });

  it('adds time forward to the running event and following events', async () => {
    vi.setSystemTime('jan 1 10:00:00');
    await loadRundown(
      makeEvent('first', at(10), 10 * MINUTE),
      makeEvent('second', at(10, 10), 10 * MINUTE, { linkStart: true }),
    );
    expect(runtimeService.startById('first')).toBe(true);

    runtimeService.addTime(5 * MINUTE);

    expect(eventInRundown('first')).toMatchObject({
      timeStart: at(10),
      timeEnd: at(10, 15),
      duration: 15 * MINUTE,
    });
    expect(eventInRundown('second')).toMatchObject({ timeStart: at(10, 15), timeEnd: at(10, 25) });
    const state = runtimeState.getState();
    expect(state.timer.current).toBe(15 * MINUTE);
    expect(state.timer.addedTime).toBe(0);
    expect(state.timer.expectedFinish).toBe(at(10, 15));
  });

  it('clamps the schedule when removing more than the event duration and keeps overtime', async () => {
    vi.setSystemTime('jan 1 10:00:00');
    await loadRundown(
      makeEvent('first', at(10), 10 * MINUTE),
      makeEvent('second', at(10, 10), 10 * MINUTE, { linkStart: true }),
    );
    expect(runtimeService.startById('first')).toBe(true);

    runtimeService.addTime(-15 * MINUTE);

    expect(eventInRundown('first')).toMatchObject({ timeStart: at(10), timeEnd: at(10), duration: 0 });
    expect(eventInRundown('second')).toMatchObject({ timeStart: at(10), timeEnd: at(10, 10), duration: 10 * MINUTE });
    const state = runtimeState.getState();
    expect(state.timer.current).toBe(-5 * MINUTE);
    expect(state.timer.addedTime).toBe(-5 * MINUTE);
  });
});
