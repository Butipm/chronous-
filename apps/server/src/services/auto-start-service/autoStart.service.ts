import { LogOrigin, RefetchKey } from 'ontime-types';

import * as logger from '../../api-data/logs/logs.service.js';
import { getRundownMetadata } from '../../api-data/rundown/rundown.dao.js';
import { getDataProvider } from '../../classes/data-provider/DataProvider.js';
import * as runtimeState from '../../stores/runtimeState.js';
import { onChange } from '../change-service/change.service.js';
import { runtimeService } from '../runtime-service/runtime.service.js';
import { decideAutoStart, getNextAutoStart, isAutoStartDue } from './autoStart.utils.js';

/**
 * Arms Roll at the configured local time once a day
 */
export class AutoStartService {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopListening: (() => void) | undefined;

  init() {
    this.stopListening = onChange((change) => {
      if (change.target === RefetchKey.Settings || change.target === RefetchKey.All) {
        // a change landing in the scheduled millisecond must not re-arm another run today
        this.arm(false);
      }
    });
    this.arm();
  }

  shutdown() {
    this.clearTimer();
    this.stopListening?.();
    this.stopListening = undefined;
  }

  private clearTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** Schedules the next occurrence; after firing, today's occurrence is already spent */
  private arm(includeNow = true) {
    this.clearTimer();
    const { autoStart } = getDataProvider().getSettings();
    if (!autoStart.enabled) return;

    const schedule = getNextAutoStart(Date.now(), autoStart.time, includeNow);
    if (!schedule) return;

    this.timer = setTimeout(() => this.run(), schedule.delay);
  }

  private run() {
    this.timer = null;
    const { autoStart } = getDataProvider().getSettings();
    if (!autoStart.enabled) return;

    if (!isAutoStartDue(Date.now(), autoStart.time)) {
      logger.info(LogOrigin.Playback, 'Auto-start skipped', { reason: 'clock-mismatch' });
      this.arm(false);
      return;
    }

    const decision = decideAutoStart({
      playback: runtimeState.getState().timer.playback,
      numPlayableEvents: getRundownMetadata().playableEventOrder.length,
    });

    if (decision === 'start') {
      logger.info(LogOrigin.Playback, 'Auto-start triggered', { time: autoStart.time });
      runtimeService.roll();
    } else {
      logger.info(LogOrigin.Playback, 'Auto-start skipped', { reason: decision.replace('skip-', '') });
    }

    this.arm(false);
  }
}

export const autoStartService = new AutoStartService();
