import { OntimeEntry, OntimeEvent, SupportedEntry } from 'ontime-types';
import { MILLIS_PER_HOUR, MILLIS_PER_MINUTE } from 'ontime-utils';
import { describe, expect, it } from 'vitest';

import {
  buildBulkPayload,
  DraftRow,
  getFirstEventStart,
  getLastEventEnd,
  isDraftRowEmpty,
  parseTimeInput,
  syncLinkedStarts,
} from '../addMultiple.utils';

const row = (overrides: Partial<DraftRow>): DraftRow => ({
  id: 'row',
  title: '',
  duration: '',
  start: '',
  note: '',
  linked: true,
  ...overrides,
});

describe('parseTimeInput()', () => {
  it('parses clock times', () => {
    expect(parseTimeInput('09:00')).toBe(9 * MILLIS_PER_HOUR);
    expect(parseTimeInput('00:10:30')).toBe(10 * MILLIS_PER_MINUTE + 30_000);
    expect(parseTimeInput('23:59:59')).toBe(86_399_000);
  });

  it('parses compact duration forms', () => {
    expect(parseTimeInput('10m')).toBe(10 * MILLIS_PER_MINUTE);
    expect(parseTimeInput('1h30m')).toBe(90 * MILLIS_PER_MINUTE);
    expect(parseTimeInput('45s')).toBe(45_000);
  });

  it('rejects invalid or out of range values', () => {
    expect(parseTimeInput('')).toBeNull();
    expect(parseTimeInput('abc')).toBeNull();
    expect(parseTimeInput('10:99')).toBeNull();
    expect(parseTimeInput('24:00')).toBeNull();
    expect(parseTimeInput('-5m')).toBeNull();
  });
});

describe('isDraftRowEmpty()', () => {
  it('treats a blank row as empty even when its linked start is filled for display', () => {
    expect(isDraftRowEmpty(row({ start: '09:00:00' }))).toBe(true);
  });

  it('ignores the start when deciding whether a row is empty', () => {
    expect(isDraftRowEmpty(row({ linked: false, start: '09:00:00' }))).toBe(true);
  });

  it('does not treat rows with content as empty', () => {
    expect(isDraftRowEmpty(row({ title: 'Intro' }))).toBe(false);
    expect(isDraftRowEmpty(row({ duration: '5m' }))).toBe(false);
    expect(isDraftRowEmpty(row({ note: 'check mic' }))).toBe(false);
  });
});

describe('syncLinkedStarts()', () => {
  it('fills linked rows from the previous row end', () => {
    const rows = [
      row({ id: 'a', duration: '10m', start: '09:00:00' }),
      row({ id: 'b', duration: '5m' }),
      row({ id: 'c', duration: '2m' }),
    ];
    const synced = syncLinkedStarts(rows, 9 * MILLIS_PER_HOUR);
    expect(synced.map((r) => r.start)).toStrictEqual(['09:00:00', '09:10:00', '09:15:00']);
  });

  it('restarts the chain after an edited start and keeps the gap', () => {
    const rows = [
      row({ id: 'a', duration: '10m' }),
      row({ id: 'b', duration: '5m', linked: false, start: '10:00:00' }),
      row({ id: 'c', duration: '2m' }),
    ];
    const synced = syncLinkedStarts(rows, 9 * MILLIS_PER_HOUR);
    expect(synced[0].start).toBe('09:00:00');
    expect(synced[1].start).toBe('10:00:00');
    expect(synced[2].start).toBe('10:05:00');
  });

  it('makes the first row of an empty rundown explicit', () => {
    const synced = syncLinkedStarts([row({ id: 'a', duration: '10m' })], null, 9 * MILLIS_PER_HOUR);
    expect(synced[0].linked).toBe(false);
    expect(synced[0].start).toBe('09:00:00');
  });
});

describe('buildBulkPayload()', () => {
  it('ignores empty rows and links the rest to the previous event', () => {
    const rows = [
      row({ id: 'a', title: 'Intro', duration: '10m' }),
      row({ id: 'empty', start: '09:10:00' }),
      row({ id: 'b', title: 'Talk', duration: '5m' }),
    ];
    const { payload, rowErrors } = buildBulkPayload(rows, 9 * MILLIS_PER_HOUR);
    expect(rowErrors).toStrictEqual({});
    expect(payload).toStrictEqual([
      { title: 'Intro', duration: 10 * MILLIS_PER_MINUTE, note: '' },
      { title: 'Talk', duration: 5 * MILLIS_PER_MINUTE, note: '' },
    ]);
  });

  it('sends an edited start as an explicit time', () => {
    const rows = [
      row({ id: 'a', title: 'Intro', duration: '10m' }),
      row({ id: 'b', title: 'Late', duration: '5m', linked: false, start: '10:00:00' }),
      row({ id: 'c', title: 'After', duration: '5m' }),
    ];
    const { payload } = buildBulkPayload(rows, 9 * MILLIS_PER_HOUR);
    expect(payload).toStrictEqual([
      { title: 'Intro', duration: 10 * MILLIS_PER_MINUTE, note: '' },
      { title: 'Late', duration: 5 * MILLIS_PER_MINUTE, note: '', timeStart: 10 * MILLIS_PER_HOUR },
      { title: 'After', duration: 5 * MILLIS_PER_MINUTE, note: '' },
    ]);
  });

  it('reports errors per row without producing a partial save', () => {
    const rows = [
      row({ id: 'a', title: 'Good', duration: '10m', linked: false, start: '09:00:00' }),
      row({ id: 'b', title: 'No duration' }),
      row({ id: 'c', title: 'Bad duration', duration: 'abc' }),
      row({ id: 'd', title: 'No start', duration: '5m', linked: false, start: '' }),
    ];
    const { payload, rowErrors } = buildBulkPayload(rows, null);
    expect(payload.map((entry) => entry.title)).toStrictEqual(['Good']);
    expect(rowErrors).toMatchObject({
      b: 'Duration is required',
      c: 'Duration is not valid',
      d: 'Start is required',
    });
  });

  it('requires a start for the first row of an empty rundown', () => {
    const rows = [row({ id: 'a', title: 'First', duration: '10m', linked: false, start: '' })];
    expect(buildBulkPayload(rows, null).rowErrors).toStrictEqual({ a: 'Start is required' });

    const prefilled = [row({ id: 'a', title: 'First', duration: '10m', linked: false, start: '09:00:00' })];
    const { payload, rowErrors } = buildBulkPayload(prefilled, null);
    expect(rowErrors).toStrictEqual({});
    expect(payload[0].timeStart).toBe(9 * MILLIS_PER_HOUR);
  });
});

describe('rundown lookups', () => {
  const makeEvent = (id: string, timeStart: number, timeEnd: number, skip = false) =>
    ({ id, type: SupportedEntry.Event, timeStart, timeEnd, skip }) as OntimeEvent;
  const entries: Record<string, OntimeEntry> = {
    skipped: makeEvent('skipped', 0, 1000, true),
    first: makeEvent('first', 9 * MILLIS_PER_HOUR, 10 * MILLIS_PER_HOUR),
    last: makeEvent('last', 11 * MILLIS_PER_HOUR, 12 * MILLIS_PER_HOUR),
  };
  const flatOrder = ['skipped', 'first', 'last'];

  it('finds the first playable event start', () => {
    expect(getFirstEventStart(entries, flatOrder)).toBe(9 * MILLIS_PER_HOUR);
    expect(getFirstEventStart({}, [])).toBeNull();
  });

  it('finds the last playable event end', () => {
    expect(getLastEventEnd(entries, flatOrder)).toBe(12 * MILLIS_PER_HOUR);
    expect(getLastEventEnd({}, [])).toBeNull();
  });
});
