import { BulkEventInput, EntryId, OntimeEntry, isOntimeEvent } from 'ontime-types';
import { dayInMs, millisToString, parseUserTime } from 'ontime-utils';

export type DraftRowColumn = 'title' | 'duration' | 'start' | 'note';

export type DraftRow = {
  id: string;
  title: string;
  duration: string;
  start: string;
  note: string;
  /** linked rows follow the previous event's end; their start is filled in for display only */
  linked: boolean;
  /** last valid end known for the row, kept while a time field is mid-edit */
  lastValidEnd?: number | null;
};

export type DraftSavePlan = {
  payload: BulkEventInput[];
  sentRowIds: string[];
  rowErrors: Record<string, string>;
};

const CLOCK_PATTERN = /^\d{1,2}:\d{2}(:\d{2})?$/;
const UNIT_PATTERN = /^(?:\d+h)?(?:\d+m)?(?:\d+s)?$/i;

/** Parses a time field typed in the modal: HH:mm, HH:mm:ss or compact forms like 1h30m */
export function parseTimeInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (CLOCK_PATTERN.test(trimmed)) {
    const [hours, minutes, seconds = 0] = trimmed.split(':').map(Number);
    if (minutes > 59 || seconds > 59) return null;
    const millis = hours * 3_600_000 + minutes * 60_000 + seconds * 1_000;
    return millis < dayInMs ? millis : null;
  }

  if (/\d/.test(trimmed) && UNIT_PATTERN.test(trimmed)) {
    const millis = parseUserTime(trimmed);
    return millis < dayInMs ? millis : null;
  }

  return null;
}

/** Formats a time in milliseconds the way the modal inputs show it */
export function formatTimeInput(millis: number): string {
  return millisToString(millis);
}

function getNumericRowEnd(row: DraftRow): number | null {
  const start = parseTimeInput(row.start);
  const duration = parseTimeInput(row.duration);
  if (start === null || duration === null) return null;
  return (start + duration) % dayInMs;
}

/** End time shown for a row, derived from its start and duration and wrapping at midnight */
export function getRowEnd(row: DraftRow): string {
  const end = getNumericRowEnd(row);
  return end === null ? '' : formatTimeInput(end);
}

/** Signed change between two times of day, taking the shorter way around midnight */
function getTimeDelta(previous: number, next: number): number {
  let delta = next - previous;
  if (delta > dayInMs / 2) {
    delta -= dayInMs;
  } else if (delta < -dayInMs / 2) {
    delta += dayInMs;
  }
  return delta;
}

/**
 * Applies an edit to a draft row and moves every following row by the same end-time change,
 * so following Starts and Ends update live even when they hold their own start times.
 * Linked rows still resolve from the previous row's end.
 */
export function applyDraftRowEdit(
  rows: DraftRow[],
  rowId: string,
  patch: Partial<DraftRow>,
  baseStartMs: number | null,
  fallbackStartMs: number | null = null,
): DraftRow[] {
  const index = rows.findIndex((row) => row.id === rowId);
  if (index === -1) return rows;

  const current = rows[index];
  const previousEnd = getNumericRowEnd(current) ?? current.lastValidEnd ?? null;
  const patched: DraftRow = { ...current, ...patch };
  const patchedEnd = getNumericRowEnd(patched);
  patched.lastValidEnd = patchedEnd ?? previousEnd;
  const delta = previousEnd !== null && patchedEnd !== null ? getTimeDelta(previousEnd, patchedEnd) : 0;

  let nextRows = rows.map((row, rowIndex) => (rowIndex === index ? patched : row));
  if (delta !== 0) {
    nextRows = nextRows.map((row, rowIndex) => {
      if (rowIndex <= index || row.linked) return row;
      const start = parseTimeInput(row.start);
      if (start === null) return row;
      return { ...row, start: formatTimeInput((((start + delta) % dayInMs) + dayInMs) % dayInMs) };
    });
  }

  return syncLinkedStarts(nextRows, baseStartMs, fallbackStartMs);
}

/** A row with no content is ignored on save (start is filled in for display and does not count as content) */
export function isDraftRowEmpty(row: DraftRow): boolean {
  return row.title.trim() === '' && row.duration.trim() === '' && row.note.trim() === '';
}

/**
 * Recalculates the visible start of linked rows from the previous event end
 * When there is no existing event, the first row must start on its own (prefilled with auto-start when given)
 */
export function syncLinkedStarts(
  rows: DraftRow[],
  baseStartMs: number | null,
  fallbackStartMs: number | null = null,
): DraftRow[] {
  const nextRows = rows.map((row) => ({ ...row }));

  if (baseStartMs === null && nextRows[0]?.linked) {
    nextRows[0] = {
      ...nextRows[0],
      linked: false,
      start: fallbackStartMs === null ? '' : formatTimeInput(fallbackStartMs),
    };
  }

  let previousEnd: number | null = baseStartMs;
  for (const row of nextRows) {
    if (row.linked) {
      row.start = previousEnd === null ? '' : formatTimeInput(previousEnd);
      const duration = parseTimeInput(row.duration);
      previousEnd = previousEnd !== null && duration !== null ? (previousEnd + duration) % dayInMs : null;
    } else {
      const start = parseTimeInput(row.start);
      const duration = parseTimeInput(row.duration);
      previousEnd = start !== null && duration !== null ? (start + duration) % dayInMs : null;
    }
  }

  return nextRows;
}

/**
 * Turns the typed rows into the bulk request payload, ignoring empty rows
 * Rows that are linked to the previous event omit their start; edited starts are sent as intentional gaps
 */
export function buildBulkPayload(rows: DraftRow[], baseStartMs: number | null): DraftSavePlan {
  const payload: BulkEventInput[] = [];
  const sentRowIds: string[] = [];
  const rowErrors: Record<string, string> = {};

  let previousEnd: number | null = baseStartMs;

  for (const row of rows) {
    if (isDraftRowEmpty(row)) continue;

    const duration = parseTimeInput(row.duration);
    let error: string | null = null;
    if (duration === null) {
      error = row.duration.trim() === '' ? 'Duration is required' : 'Duration is not valid';
    }

    let timeStart: number | undefined;
    if (!(row.linked && previousEnd !== null)) {
      const start = parseTimeInput(row.start);
      if (start === null) {
        error ??= row.start.trim() === '' ? 'Start is required' : 'Start is not valid';
      } else {
        timeStart = start;
      }
    }

    if (error !== null || duration === null) {
      rowErrors[row.id] = error ?? 'Duration is not valid';
      continue;
    }

    payload.push({
      title: row.title.trim(),
      duration,
      note: row.note,
      ...(timeStart !== undefined ? { timeStart } : {}),
    });
    sentRowIds.push(row.id);

    const startBase = timeStart ?? (previousEnd as number);
    previousEnd = (startBase + duration) % dayInMs;
  }

  return { payload, sentRowIds, rowErrors };
}

/** Start time of the first playable event in the rundown, or null when there is none */
export function getFirstEventStart(entries: Record<EntryId, OntimeEntry>, flatOrder: EntryId[]): number | null {
  for (const id of flatOrder) {
    const entry = entries[id];
    if (entry && isOntimeEvent(entry) && !entry.skip) {
      return entry.timeStart;
    }
  }
  return null;
}

/** End time of the last playable event in the rundown, the reference for appended events */
export function getLastEventEnd(entries: Record<EntryId, OntimeEntry>, flatOrder: EntryId[]): number | null {
  for (let index = flatOrder.length - 1; index >= 0; index--) {
    const entry = entries[flatOrder[index]];
    if (entry && isOntimeEvent(entry) && !entry.skip) {
      return entry.timeEnd;
    }
  }
  return null;
}
