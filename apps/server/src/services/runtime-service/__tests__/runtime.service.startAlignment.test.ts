import { EndAction, OntimeEvent, Playback, TimeStrategy } from 'ontime-types';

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

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const at = (hours: number, minutes = 0, seconds = 0) => hours * HOUR + minutes * MINUTE + seconds * SECOND;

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

describe('runtime service start alignment', () => {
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

  it('moves the played event and everything after it to the computer time, leaving earlier events alone', async () => {
    vi.setSystemTime('jan 1 10:15:00');
    await loadRundown(
      makeEvent('earlier', at(9), 30 * MINUTE),
      makeEvent('played', at(9, 30), 30 * MINUTE, { linkStart: true }),
      makeEvent('follower', at(10), 15 * MINUTE, { linkStart: true }),
      makeEvent('later', at(11), 10 * MINUTE),
    );

    expect(runtimeService.startById('played')).toBe(true);

    expect(eventInRundown('earlier')).toMatchObject({
      timeStart: at(9),
      timeEnd: at(9, 30),
      linkStart: false,
    });
    // the played event no longer follows the untouched earlier event
    expect(eventInRundown('played')).toMatchObject({
      timeStart: at(10, 15),
      timeEnd: at(10, 45),
      duration: 30 * MINUTE,
      linkStart: false,
    });
    expect(eventInRundown('follower')).toMatchObject({
      timeStart: at(10, 45),
      timeEnd: at(11),
      duration: 15 * MINUTE,
      linkStart: true,
    });
    // the following event is laid out live after the previous end
    expect(eventInRundown('later')).toMatchObject({
      timeStart: at(11),
      timeEnd: at(11, 10),
      duration: 10 * MINUTE,
      linkStart: false,
    });

    const state = runtimeState.getState();
    expect(state.eventNow?.id).toBe('played');
    expect(state.timer.playback).toBe(Playback.Play);
    expect(state.timer.startedAt).toBe(at(10, 15));
    expect(state.timer.expectedFinish).toBe(at(10, 45));
    expect(state.offset.absolute).toBe(0);
  });

  it('does not move the schedule again when resuming a paused event', async () => {
    vi.setSystemTime('jan 1 10:15:00');
    await loadRundown(
      makeEvent('played', at(9, 30), 30 * MINUTE),
      makeEvent('follower', at(10), 30 * MINUTE, { linkStart: true }),
    );
    expect(runtimeService.loadById('played')).toBe(true);
    expect(runtimeService.start()).toBe(true);
    expect(eventInRundown('played')).toMatchObject({ timeStart: at(10, 15), timeEnd: at(10, 45) });

    vi.advanceTimersByTime(5 * MINUTE);
    runtimeService.pause();
    vi.advanceTimersByTime(20 * MINUTE);
    expect(runtimeService.start()).toBe(true);

    expect(eventInRundown('played')).toMatchObject({ timeStart: at(10, 15), timeEnd: at(10, 45) });
    expect(eventInRundown('follower')).toMatchObject({ timeStart: at(10, 45), timeEnd: at(11, 15) });
  });

  it('aligns across midnight without changing durations', async () => {
    vi.setSystemTime('jan 2 00:15:00');
    await loadRundown(
      makeEvent('earlier', at(22), HOUR),
      makeEvent('played', at(23), 30 * MINUTE),
      makeEvent('follower', at(23, 30), 30 * MINUTE, { linkStart: true }),
      makeEvent('after', at(0), 15 * MINUTE, { linkStart: true }),
    );

    expect(runtimeService.startById('played')).toBe(true);

    expect(eventInRundown('earlier')).toMatchObject({ timeStart: at(22), timeEnd: at(23) });
    expect(eventInRundown('played')).toMatchObject({
      timeStart: at(0, 15),
      timeEnd: at(0, 45),
      duration: 30 * MINUTE,
    });
    expect(eventInRundown('follower')).toMatchObject({
      timeStart: at(0, 45),
      timeEnd: at(1, 15),
      duration: 30 * MINUTE,
    });
    expect(eventInRundown('after')).toMatchObject({
      timeStart: at(1, 15),
      timeEnd: at(1, 30),
      duration: 15 * MINUTE,
    });
  });

  it('leaves the schedule alone when the played event is already at the computer time', async () => {
    vi.setSystemTime('jan 1 10:15:00');
    await loadRundown(makeEvent('played', at(10, 15), 30 * MINUTE));
    const revision = getCurrentRundown().revision;

    expect(runtimeService.startById('played')).toBe(true);
    expect(getCurrentRundown().revision).toBe(revision);
    expect(eventInRundown('played')).toMatchObject({ timeStart: at(10, 15), timeEnd: at(10, 45) });
  });

  it('does not move the schedule when rolling', async () => {
    vi.setSystemTime('jan 1 10:15:00');
    await loadRundown(makeEvent('one', at(10), 30 * MINUTE), makeEvent('two', at(10, 30), 30 * MINUTE));

    runtimeService.roll();

    expect(getCurrentRundown().entries.one).toMatchObject({ timeStart: at(10), timeEnd: at(10, 30) });
    expect(getCurrentRundown().entries.two).toMatchObject({ timeStart: at(10, 30), timeEnd: at(11) });
  });
});
