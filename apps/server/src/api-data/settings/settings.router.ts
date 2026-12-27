import express from 'express';
import type { Request, Response, Router } from 'express';
import { matchedData } from 'express-validator';
import { AutoStartSettings, ErrorResponse, PortInfo, Settings, TimerFeedSettings } from 'ontime-types';
import { getErrorMessage, obfuscate } from 'ontime-utils';

import { portManager } from '../../classes/port-manager/PortManager.js';
import * as appState from '../../services/app-state-service/appState.service.js';
import * as settingsDao from './settings.dao.js';
import { normaliseFeedUrl } from './settings.utils.js';
import {
  validateAutoStart,
  validateSettings,
  validateTimerFeed,
  validateWelcomeDialog,
  validateServerPort,
} from './settings.validation.js';

export const router: Router = express.Router();

router.post('/welcomedialog', validateWelcomeDialog, async (req: Request, res: Response) => {
  const show = await appState.setShowWelcomeDialog(req.body.show);
  res.status(200).json({ show });
});

router.get('/', (_req: Request, res: Response<Settings>) => {
  const settings = settingsDao.getSettings();
  const obfuscatedSettings = { ...settings };
  if (settings.editorKey) {
    obfuscatedSettings.editorKey = obfuscate(settings.editorKey);
  }

  if (settings.operatorKey) {
    obfuscatedSettings.operatorKey = obfuscate(settings.operatorKey);
  }

  res.status(200).json(obfuscatedSettings);
});

router.post('/', validateSettings, async (req: Request, res: Response<Settings | ErrorResponse>) => {
  try {
    const data = await settingsDao.editSettings(matchedData<Settings>(req));
    res.status(200).json(data);
  } catch (error) {
    const message = getErrorMessage(error);
    res.status(400).json({ message });
  }
});

router.post('/timer-feed', validateTimerFeed, async (req: Request, res: Response<Settings | ErrorResponse>) => {
  try {
    const { url, enabled } = matchedData<{ url: string | null; enabled: boolean }>(req);
    const savedUrl = url === null ? null : normaliseFeedUrl(url as string);
    const timerFeed: TimerFeedSettings = {
      url: savedUrl,
      enabled: enabled && savedUrl !== null,
    };
    const data = await settingsDao.editTimerFeed(timerFeed);
    res.status(200).json(data);
  } catch (error) {
    const message = getErrorMessage(error);
    res.status(400).json({ message });
  }
});

router.post('/auto-start', validateAutoStart, async (req: Request, res: Response<Settings | ErrorResponse>) => {
  try {
    const { enabled, time } = matchedData<AutoStartSettings>(req);
    const data = await settingsDao.editAutoStart({ enabled, time });
    res.status(200).json(data);
  } catch (error) {
    const message = getErrorMessage(error);
    res.status(400).json({ message });
  }
});

router.get('/serverport', (_req: Request, res: Response<PortInfo | ErrorResponse>) => {
  try {
    const { port, pendingRestart } = portManager.getPort();
    res.status(200).json({ port, pendingRestart });
  } catch (error) {
    const message = getErrorMessage(error);
    res.status(500).json({ message });
  }
});

router.post('/serverport', validateServerPort, async (req: Request, res: Response<PortInfo | ErrorResponse>) => {
  try {
    const { serverPort } = matchedData<{ serverPort: number }>(req);
    portManager.changePort(serverPort);
    const { port, pendingRestart } = portManager.getPort();

    res.status(200).json({ port, pendingRestart });
  } catch (error) {
    const message = getErrorMessage(error);
    res.status(400).json({ message });
  }
});
