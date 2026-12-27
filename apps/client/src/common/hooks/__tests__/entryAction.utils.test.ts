import { OntimeDelay, OntimeEntry, OntimeEvent, Rundown, SupportedEntry, TimeStrategy } from 'ontime-types';

import { isStaleRundown, patchEntry, patchRundownEntry } from '../entryAction.utils';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const makeTimedEvent = (id: string, overrides: Partial<OntimeEvent> = {}): OntimeEvent =>
  ({
    id,
    type: SupportedEntry.Event,
    title: id,
    revision: 0,
    timeStart: 9 * HOUR,
    duration: HOUR,
    timeEnd: 10 * HOUR,
    timeStrategy: TimeStrategy.LockDuration,
    linkStart: false,
    skip: false,
    ...overrides,
  }) as OntimeEvent;

const makeRundown = (...events: OntimeEvent[]): Rundown => {
  const entries = Object.fromEntries(events.map((entry) => [entry.id, entry]));
  const order = events.map((entry) => entry.id);
  return { id: 'rundown', title: 'Rundown', order, flatOrder: order, entries, revision: 5 };
};

const makeEvent = (revision: number, patch: Partial<OntimeEvent> = {}) =>
  ({ id: 'event', type: SupportedEntry.Event, title: 'title', revision, ...patch }) as OntimeEvent;
const makeDelay = () => ({ id: 'delay', type: SupportedEntry.Delay, duration: 0 }) as OntimeDelay;

describe('patchEntry', () => {
  it('applies the patch and advances the revision, as the server does', () => {
    const patched = patchEntry(makeEvent(2), { title: 'new title' }) as OntimeEvent;
    expect(patched.title).toBe('new title');
    expect(patched.revision).toBe(3);
  });

  it('leaves delays without a revision', () => {
    const patched = patchEntry(makeDelay(), { duration: 10 }) as OntimeDelay;
    expect(patched.duration).toBe(10);
    expect('revision' in patched).toBe(false);
  });

  it('keeps the entry and its revision when the patch changes nothing, as the server does', () => {
    const entry = makeEvent(2);
    expect(patchEntry(entry, { id: 'event', title: 'title' })).toBe(entry);
  });

  it('merges custom fields, as the server does', () => {
    const patched = patchEntry(makeEvent(2, { custom: { a: 'a', b: 'b' } }), { custom: { b: 'new' } }) as OntimeEvent;
    expect(patched.custom).toEqual({ a: 'a', b: 'new' });
  });

  it('does not let a patch overwrite the revision it computes', () => {
    const patched = patchEntry(makeEvent(2), { revision: 99 } as Partial<OntimeEntry>) as OntimeEvent;
    expect(patched.revision).toBe(3);
  });
});

describe('patchRundownEntry', () => {
  it('recalculates end and duration from a start edit', () => {
    const patched = patchRundownEntry(makeRundown(makeTimedEvent('a')), { id: 'a', timeStart: 9.5 * HOUR });
    expect(patched.entries.a).toMatchObject({
      timeStart: 9.5 * HOUR,
      timeEnd: 10.5 * HOUR,
      duration: HOUR,
      timeStrategy: TimeStrategy.LockDuration,
    });
  });

  it('keeps a locked end and shortens the duration when start moves later', () => {
    const rundown = makeRundown(makeTimedEvent('a', { timeStrategy: TimeStrategy.LockEnd }));
    const patched = patchRundownEntry(rundown, { id: 'a', timeStart: 9.5 * HOUR });
    expect(patched.entries.a).toMatchObject({
      timeStart: 9.5 * HOUR,
      timeEnd: 10 * HOUR,
      duration: 30 * MINUTE,
      timeStrategy: TimeStrategy.LockEnd,
    });
  });

  it('shifts unlinked following events too, preserving their gaps', () => {
    const rundown = makeRundown(
      makeTimedEvent('a'),
      makeTimedEvent('b', {
        timeStart: 10.5 * HOUR,
        timeEnd: 10.75 * HOUR,
        duration: 15 * MINUTE,
      }),
      makeTimedEvent('c', {
        timeStart: 12 * HOUR,
        timeEnd: 12.25 * HOUR,
        duration: 15 * MINUTE,
      }),
    );
    const patched = patchRundownEntry(rundown, { id: 'a', duration: 2 * HOUR });
    expect(patched.entries.b).toMatchObject({
      timeStart: 11.5 * HOUR,
      timeEnd: 11.75 * HOUR,
      duration: 15 * MINUTE,
      linkStart: false,
    });
    expect(patched.entries.c).toMatchObject({
      timeStart: 13 * HOUR,
      timeEnd: 13.25 * HOUR,
      duration: 15 * MINUTE,
      linkStart: false,
    });
  });

  it('shifts following events across midnight by the end change', () => {
    const rundown = makeRundown(
      makeTimedEvent('a', {
        timeStart: 23.5 * HOUR,
        timeEnd: 23.5 * HOUR + 20 * MINUTE,
        duration: 20 * MINUTE,
      }),
      makeTimedEvent('b', {
        timeStart: 10 * MINUTE,
        timeEnd: 20 * MINUTE,
        duration: 10 * MINUTE,
      }),
    );
    const patched = patchRundownEntry(rundown, { id: 'a', duration: 40 * MINUTE });
    expect(patched.entries.a).toMatchObject({
      timeStart: 23.5 * HOUR,
      timeEnd: 10 * MINUTE,
      duration: 40 * MINUTE,
    });
    expect(patched.entries.b).toMatchObject({ timeStart: 30 * MINUTE, timeEnd: 40 * MINUTE });
  });

  it('shifts linked events after the edited event', () => {
    const rundown = makeRundown(
      makeTimedEvent('a'),
      makeTimedEvent('b', {
        timeStart: 10 * HOUR,
        timeEnd: 10.5 * HOUR,
        duration: 30 * MINUTE,
        linkStart: true,
      }),
      makeTimedEvent('c', {
        timeStart: 10.5 * HOUR,
        timeEnd: 10.75 * HOUR,
        duration: 15 * MINUTE,
        linkStart: true,
      }),
    );
    const patched = patchRundownEntry(rundown, { id: 'a', duration: 2 * HOUR });
    expect(patched.entries.b).toMatchObject({ timeStart: 11 * HOUR, timeEnd: 11.5 * HOUR, duration: 30 * MINUTE });
    expect(patched.entries.c).toMatchObject({ timeStart: 11.5 * HOUR, timeEnd: 11.75 * HOUR });
  });

  it('links past skipped events to the previous playable end', () => {
    const rundown = makeRundown(
      makeTimedEvent('a'),
      makeTimedEvent('skipped', {
        skip: true,
        timeStart: 10 * HOUR,
        timeEnd: 10.25 * HOUR,
        duration: 15 * MINUTE,
      }),
      makeTimedEvent('c', {
        timeStart: 10.25 * HOUR,
        timeEnd: 10.75 * HOUR,
        duration: 30 * MINUTE,
        linkStart: true,
      }),
    );
    const patched = patchRundownEntry(rundown, { id: 'a', duration: 2 * HOUR });
    expect(patched.entries.c).toMatchObject({ timeStart: 11 * HOUR, timeEnd: 11.5 * HOUR });
  });

  it('relinks an event when linkStart is enabled', () => {
    const rundown = makeRundown(
      makeTimedEvent('a'),
      makeTimedEvent('b', {
        timeStart: 12 * HOUR,
        timeEnd: 12.5 * HOUR,
        duration: 30 * MINUTE,
      }),
    );
    const patched = patchRundownEntry(rundown, { id: 'b', linkStart: true });
    expect(patched.entries.b).toMatchObject({
      linkStart: true,
      timeStart: 10 * HOUR,
      timeEnd: 10.5 * HOUR,
      duration: 30 * MINUTE,
    });
  });

  it('leaves linked events untouched when a non-time field changes', () => {
    const linked = makeTimedEvent('b', {
      timeStart: 10 * HOUR,
      timeEnd: 10.5 * HOUR,
      duration: 30 * MINUTE,
      linkStart: true,
    });
    const rundown = makeRundown(makeTimedEvent('a'), linked);
    const patched = patchRundownEntry(rundown, { id: 'a', title: 'new title' });
    expect(patched.entries.b).toBe(linked);
  });
});

describe('isStaleRundown', () => {
  const cached = (revision: number) => ({ revision }) as Rundown;

  it('rejects a response which predates what we hold', () => {
    expect(isStaleRundown(cached(5), 4)).toBe(true);
  });

  it('accepts a response which matches or supersedes what we hold, or replaces an optimistic rundown', () => {
    expect(isStaleRundown(cached(5), 5)).toBe(false);
    expect(isStaleRundown(cached(-1), 3)).toBe(false);
    expect(isStaleRundown(undefined, 3)).toBe(false);
  });
});
