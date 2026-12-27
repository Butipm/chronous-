import {
  OntimeEntry,
  OntimeEvent,
  Rundown,
  TimeStrategy,
  isOntimeEvent,
  isOntimeGroup,
  isOntimeMilestone,
  isPlayableEvent,
} from 'ontime-types';
import { dayInMs, getLinkedTimes, validateTimes } from 'ontime-utils';

/**
 * Applies a patch the way the server does, revision included,
 * so the optimistic entry matches the one the server returns.
 * Mirrors hasChanges and applyPatchToEntry in the rundown service.
 */
export function patchEntry(entry: OntimeEntry, patch: Partial<OntimeEntry>): OntimeEntry {
  if (!hasChanges(entry, patch)) {
    return entry;
  }
  if (isOntimeEvent(entry) || isOntimeGroup(entry) || isOntimeMilestone(entry)) {
    const { custom, ...rest } = patch as Partial<typeof entry>;
    // a patch names only the custom fields it changes
    return { ...entry, ...rest, custom: { ...entry.custom, ...custom }, revision: entry.revision + 1 } as OntimeEntry;
  }
  return { ...entry, ...patch } as OntimeEntry;
}

function hasChanges(entry: OntimeEntry, patch: Partial<OntimeEntry>): boolean {
  return Object.keys(patch).some(
    (key) => !Object.hasOwn(entry, key) || entry[key as keyof OntimeEntry] !== patch[key as keyof Partial<OntimeEntry>],
  );
}

/**
 * Applies a patch optimistically the way the server does: recalculates the event's
 * derived times from its time strategy and shifts every event after it by the same
 * end-time change, so Start, End and Duration stay consistent locally before the
 * server responds.
 */
export function patchRundownEntry(rundown: Rundown, patch: Partial<OntimeEntry>): Rundown {
  const targetId = patch.id;
  if (!targetId || !rundown.entries[targetId]) {
    return rundown;
  }

  const nextEntries = { ...rundown.entries };
  let changed = false;
  let previousEvent: OntimeEvent | null = null;
  let endDelta = 0;
  let sawTarget = false;

  for (const id of rundown.flatOrder) {
    const original = rundown.entries[id];
    if (!original) continue;

    let entry = id === targetId ? patchEntry(original, patch) : original;

    if (isOntimeEvent(entry)) {
      if (id === targetId && isOntimeEvent(original) && entry !== original) {
        entry = applyEventTimes(original, entry, patch as Partial<OntimeEvent>);
      }

      if (id === targetId) {
        sawTarget = true;
        entry = resolveLinkedEvent(entry, previousEvent);
        endDelta = isOntimeEvent(original) ? getTimeDelta(original.timeEnd, entry.timeEnd) : 0;
      } else if (sawTarget && endDelta !== 0) {
        entry = shiftEvent(entry, endDelta);
        entry = resolveLinkedEvent(entry, previousEvent);
      } else {
        entry = resolveLinkedEvent(entry, previousEvent);
      }

      if (isPlayableEvent(entry)) {
        previousEvent = entry;
      }
    }

    if (entry !== original) {
      nextEntries[id] = entry;
      changed = true;
    }
  }

  if (!changed) return rundown;
  return { ...rundown, entries: nextEntries };
}

function normaliseTimeOfDay(value: number): number {
  return ((value % dayInMs) + dayInMs) % dayInMs;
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

function shiftEvent(entry: OntimeEvent, delta: number): OntimeEvent {
  const timeStart = normaliseTimeOfDay(entry.timeStart + delta);
  const timeEnd = normaliseTimeOfDay(entry.timeEnd + delta);
  if (timeStart === entry.timeStart && timeEnd === entry.timeEnd) {
    return entry;
  }
  return { ...entry, timeStart, timeEnd };
}

function resolveLinkedEvent(entry: OntimeEvent, previousEvent: OntimeEvent | null): OntimeEvent {
  if (!entry.linkStart) {
    return entry;
  }
  if (previousEvent === null) {
    return { ...entry, linkStart: false };
  }
  const linkedTimes = getLinkedTimes(entry, previousEvent);
  if (
    linkedTimes.timeStart === entry.timeStart &&
    linkedTimes.timeEnd === entry.timeEnd &&
    linkedTimes.duration === entry.duration
  ) {
    return entry;
  }
  return { ...entry, ...linkedTimes };
}

function inferStrategy(end: unknown, duration: unknown, fallback: TimeStrategy): TimeStrategy {
  if (end && !duration) {
    return TimeStrategy.LockEnd;
  }
  if (!end && duration) {
    return TimeStrategy.LockDuration;
  }
  return fallback;
}

function applyEventTimes(original: OntimeEvent, merged: OntimeEvent, patch: Partial<OntimeEvent>): OntimeEvent {
  const { timeStart, timeEnd, duration, timeStrategy } = validateTimes(
    patch.timeStart ?? original.timeStart,
    patch.timeEnd ?? original.timeEnd,
    patch.duration ?? original.duration,
    patch.timeStrategy ?? inferStrategy(patch.timeEnd, patch.duration, original.timeStrategy),
  );
  return { ...merged, timeStart, timeEnd, duration, timeStrategy };
}

/**
 * Whether a rundown from the server predates the one we hold.
 * An optimistic rundown carries revision -1, so a response always supersedes it.
 */
export function isStaleRundown(cachedRundown: Rundown | undefined, incomingRevision: number): boolean {
  return cachedRundown !== undefined && incomingRevision < cachedRundown.revision;
}
