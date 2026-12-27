import { Settings } from 'ontime-types';

import { parseSettings } from '../settings.parser.js';

describe('parseSettings()', () => {
  it('throws if settings object does not exist', () => {
    expect(() => parseSettings({})).toThrow('ERROR: unable to parse settings, missing or incorrect version');
  });

  it('returns an a base model as long as we have the app version', () => {
    const result = parseSettings({ settings: { version: '1' } as Settings });
    expect(result).toBeTypeOf('object');
    expect(result).toMatchObject({
      version: expect.any(String),
      editorKey: null,
      operatorKey: null,
      timeFormat: '24',
      language: 'en',
      auxTimerNames: ['', '', ''],
      timerFeed: { url: null, enabled: false },
      autoStart: { enabled: false, time: '09:00' },
    });
  });

  it('carries custom aux timer names through and pads to a length-3 array', () => {
    const result = parseSettings({
      settings: { version: '1', auxTimerNames: ['Speaker'] } as unknown as Settings,
    });
    expect(result.auxTimerNames).toStrictEqual(['Speaker', '', '']);
  });

  it('carries a saved timer feed address and sharing state through', () => {
    const result = parseSettings({
      settings: {
        version: '1',
        timerFeed: { url: 'http://192.168.1.20:5505/', enabled: true },
      } as unknown as Settings,
    });
    expect(result.timerFeed).toStrictEqual({ url: 'http://192.168.1.20:5505/', enabled: true });
  });

  it('keeps the saved address when sharing was turned off', () => {
    const result = parseSettings({
      settings: {
        version: '1',
        timerFeed: { url: 'http://localhost:5505/', enabled: false },
      } as unknown as Settings,
    });
    expect(result.timerFeed).toStrictEqual({ url: 'http://localhost:5505/', enabled: false });
  });

  it('carries a valid auto-start setting through', () => {
    const result = parseSettings({
      settings: { version: '1', autoStart: { enabled: true, time: '08:30' } } as unknown as Settings,
    });
    expect(result.autoStart).toStrictEqual({ enabled: true, time: '08:30' });
  });

  it('falls back to a safe auto-start when the saved time is invalid', () => {
    const result = parseSettings({
      settings: { version: '1', autoStart: { enabled: true, time: '25:00' } } as unknown as Settings,
    });
    expect(result.autoStart).toStrictEqual({ enabled: false, time: '09:00' });
  });

  it('drops an unsupported feed address and cannot enable an empty one', () => {
    const invalid = parseSettings({
      settings: { version: '1', timerFeed: { url: 'javascript:alert(1)', enabled: true } } as unknown as Settings,
    });
    expect(invalid.timerFeed).toStrictEqual({ url: null, enabled: false });

    const empty = parseSettings({
      settings: { version: '1', timerFeed: { url: null, enabled: true } } as unknown as Settings,
    });
    expect(empty.timerFeed).toStrictEqual({ url: null, enabled: false });
  });
});
