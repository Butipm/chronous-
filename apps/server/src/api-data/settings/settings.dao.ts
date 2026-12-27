import { deepEqual } from 'fast-equals';
import { type AutoStartSettings, RefetchKey, type Settings, type TimerFeedSettings } from 'ontime-types';

import { getDataProvider } from '../../classes/data-provider/DataProvider.js';
import { auxTimerService } from '../../services/aux-timer-service/auxTimer.service.js';
import { notifyChange } from '../../services/change-service/change.service.js';
import * as messageService from '../../services/message-service/message.service.js';
import { activeFeedUrl, sanitiseAutoStart, sanitiseTimerFeed } from './settings.utils.js';

/**
 * Gets the stored settings
 */
export function getSettings(): Readonly<Settings> {
  return getDataProvider().getSettings();
}

/**
 * Replaces the stored settings, keeping the stored app version.
 * Fields missing from clients that predate them keep their stored value
 */
export async function editSettings(newData: Settings): Promise<Settings> {
  const settings = getDataProvider().getSettings();
  const incoming = newData as Partial<Settings>;
  const data: Settings = {
    ...newData,
    version: settings.version,
    timerFeed:
      incoming.timerFeed === undefined ? settings.timerFeed : sanitiseTimerFeed(incoming.timerFeed, settings.timerFeed),
    autoStart:
      incoming.autoStart === undefined ? settings.autoStart : sanitiseAutoStart(incoming.autoStart, settings.autoStart),
  };

  if (deepEqual(data, settings)) {
    return data;
  }

  await getDataProvider().setSettings(data);
  // keep the runtime aux timers in sync so consumers get the new names live
  if (!deepEqual(data.auxTimerNames, settings.auxTimerNames)) {
    auxTimerService.loadNames(data.auxTimerNames);
  }
  // the shared timer feed follows the saved address and whether it is being shared
  const feedBefore = activeFeedUrl(settings);
  const feedAfter = activeFeedUrl(data);
  if (feedBefore !== feedAfter) {
    messageService.patch({ timer: { feedUrl: feedAfter } });
  }
  notifyChange(RefetchKey.Settings);

  return data;
}

/**
 * Saves the timer feed address and whether it is being shared
 */
export async function editTimerFeed(timerFeed: TimerFeedSettings): Promise<Settings> {
  const settings = getDataProvider().getSettings();
  return editSettings({ ...settings, timerFeed });
}

/**
 * Saves whether and when the scheduler arms Roll each day
 */
export async function editAutoStart(autoStart: AutoStartSettings): Promise<Settings> {
  const settings = getDataProvider().getSettings();
  return editSettings({ ...settings, autoStart });
}
