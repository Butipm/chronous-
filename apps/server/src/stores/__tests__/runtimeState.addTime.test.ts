import { Instant, OntimeEvent, PlayableEvent } from 'ontime-types';
import { MILLIS_PER_SECOND as SEC } from 'ontime-utils';

import { makeOntimeEvent, makeRundown } from '../../api-data/rundown/__mocks__/rundown.mocks.js';
import { rundownCache } from '../../api-data/rundown/rundown.dao.js';
import { initRundown } from '../../api-data/rundown/rundown.service.js';
import { addTime, clearState, getState, load, start, update, updateRundownData } from '../runtimeState.js';

vi.mock('../../classes/data-provider/DataProvider.js', () => ({
  getDataProvider: vi.fn(() => ({
    setCustomFields: vi.fn((newData: unknown) => newData),
    setRundown: vi.fn((newData: unknown) => newData),
    getAutomation: vi.fn(() => ({
      enabledAutomations: false,
      enabledOscIn: false,
      oscPortIn: 0,
      triggers: [],
      automations: {},
    })),
  })),
}));

const base = new Date('jan 1 00:00:00').getTime();
const at = (offset: number) => (base + offset) as Instant;
const ids = ['a', 'b', 'c', 'd'] as const;

describe('adding time against a planned schedule', () => {
  async function setup() {
    vi.useFakeTimers();
    vi.setSystemTime(base);
    const entries = {
      a: makeOntimeEvent({ id: 'a', timeStart: 0, timeEnd: 20 * SEC, duration: 20 * SEC, linkStart: false }),
      b: makeOntimeEvent({ id: 'b', timeStart: 20 * SEC, timeEnd: 30 * SEC, duration: 10 * SEC, linkStart: true }),
      c: makeOntimeEvent({ id: 'c', timeStart: 40 * SEC, timeEnd: 50 * SEC, duration: 10 * SEC, linkStart: false }),
      d: makeOntimeEvent({ id: 'd', timeStart: 50 * SEC, timeEnd: 55 * SEC, duration: 5 * SEC, linkStart: true }),
    };
    await initRundown(makeRundown({ entries, order: ['a', 'b', 'c', 'd'] }), {});
    vi.runAllTimers();
    const { rundown, metadata } = rundownCache.get();
    updateRundownData(metadata);
    clearState();
    load(entries.a as PlayableEvent, rundown, metadata);
    start(undefined, at(0));
    return { rundown, metadata };
  }

  function plannedTimes() {
    const { entries } = rundownCache.get().rundown;
    return Object.fromEntries(
      ids.map((id) => {
        const entry = entries[id] as OntimeEvent;
        return [id, { timeStart: entry.timeStart, timeEnd: entry.timeEnd, duration: entry.duration }];
      }),
    );
  }

  afterEach(() => {
    clearState();
    vi.useRealTimers();
  });

  it('changes expected times only and leaves the saved plan untouched', async () => {
    await setup();
    const planBefore = plannedTimes();

    // 25s in: 5s overrun, which the 10s gap before c absorbs
    vi.setSystemTime(at(25 * SEC));
    update(at(25 * SEC));
    expect(getState().offset.expectedRundownEnd).toBe(55 * SEC);

    addTime(15 * SEC, at(25 * SEC));

    const state = getState();
    expect(state.offset.absolute).toBe(15 * SEC);
    // the 15s offset uses the 10s gap and pushes c and d 5s later
    expect(state.offset.expectedRundownEnd).toBe(60 * SEC);
    expect(plannedTimes()).toStrictEqual(planBefore);
  });
});
