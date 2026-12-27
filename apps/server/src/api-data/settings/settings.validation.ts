import { body } from 'express-validator';
import { isValidAutoStartTime, sanitiseAuxTimerNames } from 'ontime-utils';

import { requestValidationFunction } from '../../middleware/validation.js';
import { isFeedUrl, isValidAutoStartSettings, isValidTimerFeedShape } from './settings.utils.js';

/**
 * @description Validates object for POST /ontime/settings/welcomedialog
 */
export const validateWelcomeDialog = [body('show').isBoolean(), requestValidationFunction];

const pinValidator = (key: string) => {
  return body(key)
    .optional()
    .isLength({ min: 0, max: 4 })
    .customSanitizer((input) => {
      if (input === null || input.length === 0) {
        return null;
      }
      return input;
    });
};

/**
 * @description Validates object for POST /ontime/settings
 */
export const validateSettings = [
  pinValidator('editorKey'),
  pinValidator('operatorKey'),
  body('timeFormat').isString().isIn(['12', '24']).withMessage('Time format can only be "12" or "24"'),
  body('language').isString().trim().notEmpty(),
  body('auxTimerNames').isArray().withMessage('auxTimerNames must be an array').customSanitizer(sanitiseAuxTimerNames),
  body('timerFeed')
    .optional()
    .isObject()
    .withMessage('timerFeed must be an object')
    .customSanitizer((timerFeed: unknown) => {
      if (typeof timerFeed === 'object' && timerFeed !== null && 'url' in timerFeed) {
        const feed = timerFeed as { url?: unknown };
        if (typeof feed.url === 'string') {
          return { ...feed, url: feed.url.trim() };
        }
      }
      return timerFeed;
    })
    .custom((timerFeed: unknown) => isValidTimerFeedShape(timerFeed))
    .withMessage('timerFeed must have an http or https url or null, and enabled as a boolean'),
  body('autoStart')
    .optional()
    .isObject()
    .withMessage('autoStart must be an object')
    .custom((autoStart: unknown) => isValidAutoStartSettings(autoStart))
    .withMessage('autoStart must have enabled as a boolean and a 24 hour HH:mm time'),

  requestValidationFunction,
];

/**
 * @description Validates object for POST /ontime/settings/auto-start
 */
export const validateAutoStart = [
  body('enabled').isBoolean().withMessage('enabled must be a boolean').toBoolean(),
  body('time')
    .isString()
    .withMessage('time must be a string')
    .trim()
    .custom((time: string) => isValidAutoStartTime(time))
    .withMessage('time must be a 24 hour HH:mm time'),

  requestValidationFunction,
];

/**
 * @description Validates object for POST /ontime/settings/timer-feed
 */
export const validateTimerFeed = [
  body('url')
    .exists()
    .withMessage('url is required')
    .customSanitizer((value: unknown) => (typeof value === 'string' ? value.trim() : value))
    .custom((value: unknown) => value === null || (typeof value === 'string' && isFeedUrl(value)))
    .withMessage('url must be null or an http or https URL'),
  body('enabled')
    .isBoolean()
    .withMessage('enabled must be a boolean')
    .toBoolean()
    .custom((enabled: boolean, { req }) => enabled === false || typeof req.body.url === 'string')
    .withMessage('enabled requires a saved feed url'),

  requestValidationFunction,
];

export const validateServerPort = [
  body('serverPort').isPort().withMessage('Invalid value found for server port').toInt(),
  requestValidationFunction,
];
