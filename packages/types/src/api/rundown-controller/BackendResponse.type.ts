import type { EntryId, OntimeEntry, OntimeEvent } from '../../definitions/core/OntimeEntry.js';
import type { MaybeNumber } from '../../utils/utils.type.js';

export type PatchWithId<T extends OntimeEntry = OntimeEntry> = Partial<T> & { id: EntryId };

export type InsertOptions = {
  after?: EntryId | true;
  before?: EntryId | true;
};

export type EventPostPayload = Partial<OntimeEntry> & InsertOptions;

export type TransientEventPayload = Partial<OntimeEntry> & InsertOptions;

/** A row of the bulk add: linked to the previous event unless it carries an explicit start */
export type BulkEventInput = {
  title: string;
  duration: number;
  /** Start time in milliseconds from midnight; omit to link to the previous event's end */
  timeStart?: number;
  note: string;
};

export type BulkEventsPayload = {
  rows: BulkEventInput[];
};

export type BulkEventRowError = {
  /** Index of the offending row in the request */
  row: number;
  message: string;
};

export type BulkEventsResponse = {
  entries: OntimeEvent[];
};

export type ProjectRundown = {
  id: string;
  title: string;
  numEntries: number;
  revision: number;
};

export type ProjectRundownsList = {
  loaded: string;
  rundowns: ProjectRundown[];
};

export type RundownSummary = {
  duration: number;
  start: MaybeNumber;
  end: MaybeNumber;
};

export type RenumberCues = {
  ids: EntryId[];
  prefix: string;
  start: string;
  increment: string;
};
