import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { AutoStartSettings, BulkEventRowError } from 'ontime-types';
import { generateId, isValidAutoStartTime, parseAutoStartTime } from 'ontime-utils';
import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { IoAdd, IoArrowDown, IoArrowUp, IoDuplicateOutline, IoTrash } from 'react-icons/io5';

import { APP_SETTINGS } from '../../../../common/api/constants';
import { postAutoStart } from '../../../../common/api/settings';
import { maybeAxiosError } from '../../../../common/api/utils';
import Button from '../../../../common/components/buttons/Button';
import IconButton from '../../../../common/components/buttons/IconButton';
import Dialog from '../../../../common/components/dialog/Dialog';
import Input from '../../../../common/components/input/input/Input';
import Modal from '../../../../common/components/modal/Modal';
import Switch from '../../../../common/components/switch/Switch';
import InfoTooltip from '../../../../common/components/tooltip/InfoTooltip';
import { useEntryActionsContext } from '../../../../common/context/EntryActionsContext';
import useRundown from '../../../../common/hooks-query/useRundown';
import useSettings from '../../../../common/hooks-query/useSettings';
import {
  applyDraftRowEdit,
  buildBulkPayload,
  DraftRow,
  DraftRowColumn,
  formatTimeInput,
  getFirstEventStart,
  getLastEventEnd,
  getRowEnd,
  isDraftRowEmpty,
  parseTimeInput,
  syncLinkedStarts,
} from './addMultiple.utils';

import style from './AddMultipleEventsModal.module.scss';

const COLUMNS: DraftRowColumn[] = ['title', 'duration', 'start', 'note'];

type TableColumn = DraftRowColumn | 'end';

const TABLE_COLUMNS: TableColumn[] = ['title', 'duration', 'start', 'end', 'note'];

const COLUMN_LABELS: Record<TableColumn, string> = {
  title: 'Title',
  duration: 'Duration',
  start: 'Start',
  end: 'End',
  note: 'Note',
};

const COLUMN_PLACEHOLDERS: Record<DraftRowColumn, string> = {
  title: 'Title',
  duration: 'HH:mm:ss',
  start: 'HH:mm:ss',
  note: 'Note',
};

interface AddMultipleEventsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function getBulkRowErrors(error: unknown): BulkEventRowError[] | null {
  if (!axios.isAxiosError(error)) return null;
  const data = error.response?.data as { errors?: BulkEventRowError[] } | undefined;
  return Array.isArray(data?.errors) ? (data?.errors ?? null) : null;
}

function makeRow(linked: boolean, start = ''): DraftRow {
  return { id: generateId(), title: '', duration: '', start, note: '', linked };
}

export default function AddMultipleEventsModal({ isOpen, onClose }: AddMultipleEventsModalProps) {
  const { addEntriesBulk } = useEntryActionsContext();
  const { data: settings, status: settingsStatus } = useSettings();
  const queryClient = useQueryClient();
  const { data: rundown } = useRundown();

  const baseStartMs = useMemo(
    () => getLastEventEnd(rundown.entries, rundown.flatOrder),
    [rundown.entries, rundown.flatOrder],
  );
  const existingFirstStart = useMemo(
    () => getFirstEventStart(rundown.entries, rundown.flatOrder),
    [rundown.entries, rundown.flatOrder],
  );
  const isRundownEmpty = baseStartMs === null;

  const [autoStart, setAutoStart] = useState<AutoStartSettings>(() => ({ ...settings.autoStart }));
  const [rows, setRows] = useState<DraftRow[]>(() => {
    if (baseStartMs !== null) {
      return [{ ...makeRow(true), start: formatTimeInput(baseStartMs) }];
    }
    const autoStartMs = settings.autoStart.enabled ? parseAutoStartTime(settings.autoStart.time) : null;
    return [{ ...makeRow(false), start: autoStartMs !== null ? formatTimeInput(autoStartMs) : '' }];
  });
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [autoStartError, setAutoStartError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const [autoStartTouched, setAutoStartTouched] = useState(false);
  const [hasSyncedSettings, setHasSyncedSettings] = useState(false);

  const inputRefs = useRef(new Map<string, HTMLInputElement>());
  const autoStartMs = autoStart.enabled ? parseAutoStartTime(autoStart.time) : null;
  const fallbackStartMs = isRundownEmpty && autoStart.enabled ? autoStartMs : null;

  // the modal may open while settings are still placeholders: adopt the shared auto-start once they load
  useEffect(() => {
    if (hasSyncedSettings || autoStartTouched || settingsStatus === 'pending') return;
    setHasSyncedSettings(true);
    setAutoStart({ ...settings.autoStart });

    if (!isRundownEmpty || !settings.autoStart.enabled) return;
    const target = parseAutoStartTime(settings.autoStart.time);
    if (target === null) return;
    setRows((current) => {
      const [first] = current;
      if (!first || first.linked || !isDraftRowEmpty(first) || first.start.trim() !== '') return current;
      return [{ ...first, start: formatTimeInput(target) }, ...current.slice(1)];
    });
  }, [hasSyncedSettings, autoStartTouched, settingsStatus, settings.autoStart, isRundownEmpty]);

  const registerInput = (rowId: string, column: DraftRowColumn) => (element: HTMLInputElement | null) => {
    const key = `${rowId}:${column}`;
    if (element) inputRefs.current.set(key, element);
    else inputRefs.current.delete(key);
  };

  const focusCell = (rowId: string, column: DraftRowColumn) => {
    requestAnimationFrame(() => inputRefs.current.get(`${rowId}:${column}`)?.focus());
  };

  const updateRows = (updater: (current: DraftRow[]) => DraftRow[]) => {
    setRows((current) => syncLinkedStarts(updater(current), baseStartMs, fallbackStartMs));
  };

  const updateRow = (id: string, patch: Partial<DraftRow>) => {
    setRows((current) => applyDraftRowEdit(current, id, patch, baseStartMs, fallbackStartMs));
    setRowErrors((current) => {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    setFormError(null);
  };

  const addRow = () => {
    const isFirstRowInEmptyRundown = baseStartMs === null && rows.length === 0;
    const start = isFirstRowInEmptyRundown && fallbackStartMs !== null ? formatTimeInput(fallbackStartMs) : '';
    const newRow = makeRow(baseStartMs !== null || rows.length > 0, start);
    updateRows((current) => [...current, newRow]);
    focusCell(newRow.id, 'title');
  };

  const duplicateRow = () => {
    if (rows.length === 0) {
      addRow();
      return;
    }
    const focusedIndex = focusedRowId ? rows.findIndex((row) => row.id === focusedRowId) : -1;
    const index = focusedIndex >= 0 ? focusedIndex : rows.length - 1;
    const source = rows[index];
    const copy: DraftRow = { ...source, id: generateId(), linked: true, start: '' };
    updateRows((current) => [...current.slice(0, index + 1), copy, ...current.slice(index + 1)]);
    focusCell(copy.id, 'title');
  };

  const removeRow = (id: string) => {
    updateRows((current) => current.filter((row) => row.id !== id));
  };

  const moveRow = (id: string, direction: -1 | 1) => {
    updateRows((current) => {
      const index = current.findIndex((row) => row.id === id);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleCellKeyDown = (event: KeyboardEvent<HTMLInputElement>, rowIndex: number, column: DraftRowColumn) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    const columnIndex = COLUMNS.indexOf(column);
    if (columnIndex < COLUMNS.length - 1) {
      focusCell(rows[rowIndex].id, COLUMNS[columnIndex + 1]);
    } else if (rowIndex < rows.length - 1) {
      focusCell(rows[rowIndex + 1].id, 'title');
    } else {
      addRow();
    }
  };

  const changeAutoStart = (next: AutoStartSettings) => {
    setAutoStart(next);
    setAutoStartTouched(true);
    setAutoStartError(null);
    if (!isRundownEmpty || rows.length === 0) return;

    const first = rows[0];
    const previousTarget = parseAutoStartTime(autoStart.time);
    const currentStart = parseTimeInput(first.start);
    const wasAutoFilled = first.start.trim() === '' || (currentStart !== null && currentStart === previousTarget);

    if (next.enabled && wasAutoFilled && isValidAutoStartTime(next.time)) {
      const nextTarget = parseAutoStartTime(next.time);
      if (nextTarget !== null) {
        updateRows((current) =>
          current.map((row, index) =>
            index === 0 ? { ...row, start: formatTimeInput(nextTarget), linked: false } : row,
          ),
        );
      }
    }
  };

  const firstStartMs = useMemo(() => {
    if (existingFirstStart !== null) return existingFirstStart;
    const firstRow = rows.find((row) => !isDraftRowEmpty(row)) ?? rows[0];
    return firstRow ? parseTimeInput(firstRow.start) : null;
  }, [existingFirstStart, rows]);

  const configuredAutoStartMs = parseAutoStartTime(autoStart.time);
  const shouldWarnFirstEvent =
    autoStart.enabled &&
    configuredAutoStartMs !== null &&
    firstStartMs !== null &&
    firstStartMs !== configuredAutoStartMs;

  const savedAutoStart = settings.autoStart;
  const hasAutoStartChanges = autoStart.enabled !== savedAutoStart.enabled || autoStart.time !== savedAutoStart.time;
  const hasRowContent = rows.some((row) => !isDraftRowEmpty(row));
  const hasUnsavedChanges = hasAutoStartChanges || hasRowContent;

  const requestClose = () => {
    if (hasUnsavedChanges) {
      setDiscardOpen(true);
    } else {
      onClose();
    }
  };

  const handleSave = async () => {
    setFormError(null);
    setAutoStartError(null);

    const { payload, sentRowIds, rowErrors: nextRowErrors } = buildBulkPayload(rows, baseStartMs);
    setRowErrors(nextRowErrors);

    let autoStartInvalid = false;
    if (hasAutoStartChanges && !isValidAutoStartTime(autoStart.time)) {
      setAutoStartError('Enter a valid HH:mm time');
      autoStartInvalid = true;
    }

    if (Object.keys(nextRowErrors).length > 0 || autoStartInvalid) {
      return;
    }

    setIsSaving(true);
    let autoStartSaved = false;
    try {
      if (hasAutoStartChanges) {
        await postAutoStart(autoStart);
        autoStartSaved = true;
        void queryClient.invalidateQueries({ queryKey: APP_SETTINGS });
      }

      if (payload.length > 0) {
        try {
          await addEntriesBulk(payload);
        } catch (error) {
          if (autoStartSaved) {
            // the rows did not save, so do not leave the auto-start change applied on its own
            try {
              await postAutoStart(savedAutoStart);
              void queryClient.invalidateQueries({ queryKey: APP_SETTINGS });
            } catch {
              // the original failure is the useful error to show
            }
          }
          const serverErrors = getBulkRowErrors(error);
          if (serverErrors) {
            const mapped: Record<string, string> = {};
            for (const issue of serverErrors) {
              const rowId = sentRowIds[issue.row];
              if (rowId) mapped[rowId] = issue.message;
            }
            setRowErrors(mapped);
            if (Object.keys(mapped).length === 0) setFormError(maybeAxiosError(error));
            return;
          }
          setFormError(maybeAxiosError(error));
          return;
        }
      }

      onClose();
    } catch (error) {
      setFormError(maybeAxiosError(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        title='Add multiple events'
        showBackdrop
        showCloseButton
        onClose={requestClose}
        bodyElements={
          <div className={style.container}>
            <div className={style.toolbar} data-testid='add-multiple-toolbar'>
              <Button size='small' onClick={addRow}>
                <IoAdd />
                Add row
              </Button>
              <Button size='small' onClick={duplicateRow}>
                <IoDuplicateOutline />
                Duplicate
              </Button>
              <div className={style.autoStart}>
                <label className={style.autoStartLabel} htmlFor='add-multiple-auto-start-time'>
                  Auto-start
                </label>
                <InfoTooltip
                  ariaLabel='About auto-start'
                  text='Rolls the rundown once a day at this time when playback is stopped. Shared with General settings and applied when you press Save.'
                />
                <Switch
                  checked={autoStart.enabled}
                  onCheckedChange={(checked) => changeAutoStart({ ...autoStart, enabled: checked })}
                  aria-label='Enable auto-start'
                />
                <Input
                  id='add-multiple-auto-start-time'
                  type='time'
                  value={autoStart.time}
                  onChange={(event) => changeAutoStart({ ...autoStart, time: event.target.value })}
                  aria-label='Auto-start time'
                />
              </div>
            </div>

            <p className={style.tip}>
              Rows are added to the end of the rundown, linked to the previous event. Edit a row&apos;s Start to leave a
              gap; End updates from Start and Duration. Times use HH:mm:ss (or forms like 1h30m); Enter moves to the
              next cell, and Enter on the last row adds a row.
            </p>

            {autoStartError && (
              <span className={style.error} role='alert'>
                {autoStartError}
              </span>
            )}
            {shouldWarnFirstEvent && firstStartMs !== null && (
              <span className={style.warning} role='status'>
                Warning: the first event starts at {formatTimeInput(firstStartMs)}, not {autoStart.time}
              </span>
            )}
            {formError && (
              <span className={style.error} role='alert'>
                {formError}
              </span>
            )}

            <div className={style.grid}>
              <div className={style.headerRow} aria-hidden='true'>
                {TABLE_COLUMNS.map((column) => (
                  <span key={column}>{COLUMN_LABELS[column]}</span>
                ))}
                <span />
              </div>
              {rows.map((row, rowIndex) => (
                <div key={row.id} className={style.row} data-testid='add-multiple-row'>
                  {TABLE_COLUMNS.map((column) => {
                    if (column === 'end') {
                      return (
                        <div key={column} className={style.cell}>
                          <span className={style.mobileLabel}>{COLUMN_LABELS.end}</span>
                          <span
                            className={style.endValue}
                            aria-label={`Row ${rowIndex + 1} end`}
                            data-testid='add-multiple-end'
                          >
                            {getRowEnd(row)}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <label key={column} className={style.cell}>
                        <span className={style.mobileLabel}>{COLUMN_LABELS[column]}</span>
                        <Input
                          ref={registerInput(row.id, column)}
                          value={row[column]}
                          onChange={(event) => {
                            const value = event.target.value;
                            if (column === 'title') updateRow(row.id, { title: value });
                            else if (column === 'duration') updateRow(row.id, { duration: value });
                            else if (column === 'start') updateRow(row.id, { start: value, linked: false });
                            else updateRow(row.id, { note: value });
                          }}
                          onFocus={() => setFocusedRowId(row.id)}
                          onKeyDown={(event) => handleCellKeyDown(event, rowIndex, column)}
                          placeholder={COLUMN_PLACEHOLDERS[column]}
                          aria-label={`Row ${rowIndex + 1} ${COLUMN_LABELS[column].toLowerCase()}`}
                        />
                      </label>
                    );
                  })}
                  <div className={style.rowActions}>
                    <IconButton
                      size='small'
                      variant='subtle-white'
                      tabIndex={-1}
                      aria-label={`Move row ${rowIndex + 1} up`}
                      disabled={rowIndex === 0}
                      onClick={() => moveRow(row.id, -1)}
                    >
                      <IoArrowUp />
                    </IconButton>
                    <IconButton
                      size='small'
                      variant='subtle-white'
                      tabIndex={-1}
                      aria-label={`Move row ${rowIndex + 1} down`}
                      disabled={rowIndex === rows.length - 1}
                      onClick={() => moveRow(row.id, 1)}
                    >
                      <IoArrowDown />
                    </IconButton>
                    <IconButton
                      size='small'
                      variant='subtle-destructive'
                      tabIndex={-1}
                      aria-label={`Remove row ${rowIndex + 1}`}
                      onClick={() => removeRow(row.id)}
                    >
                      <IoTrash />
                    </IconButton>
                  </div>
                  {rowErrors[row.id] && (
                    <span className={style.rowError} role='alert'>
                      {rowErrors[row.id]}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        }
        footerElements={
          <>
            <Button variant='ghosted-white' size='large' onClick={requestClose}>
              Cancel
            </Button>
            <Button variant='primary' size='large' onClick={handleSave} loading={isSaving}>
              Save
            </Button>
          </>
        }
      />
      <Dialog
        isOpen={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title='Discard changes?'
        showBackdrop
        showCloseButton
        bodyElements={<>You have unsaved rows or auto-start changes. Discard them?</>}
        footerElements={
          <>
            <Button variant='ghosted-white' size='large' onClick={() => setDiscardOpen(false)}>
              Keep editing
            </Button>
            <Button
              variant='destructive'
              size='large'
              onClick={() => {
                setDiscardOpen(false);
                onClose();
              }}
            >
              Discard
            </Button>
          </>
        }
      />
    </>
  );
}
