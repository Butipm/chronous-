import { AutoStartSettings, TimerFeedSettings } from 'ontime-types';
import { isValidAutoStartTime } from 'ontime-utils';

/** Normalises a saved feed address to an http(s) URL, or null when it is not one */
export function normaliseFeedUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Whether a saved feed address is an http(s) URL the views can load */
export function isFeedUrl(value: string): boolean {
  return normaliseFeedUrl(value) !== null;
}

/**
 * Sanitises the timer feed portion of a project file, which may be missing in old projects
 */
export function sanitiseTimerFeed(value: unknown, fallback: TimerFeedSettings): TimerFeedSettings {
  if (typeof value !== 'object' || value === null) {
    return fallback;
  }

  const { url, enabled } = value as { url?: unknown; enabled?: unknown };
  const parsedUrl = typeof url === 'string' ? normaliseFeedUrl(url) : null;
  return { url: parsedUrl, enabled: parsedUrl !== null && enabled === true };
}

/** Whether a timer feed payload has the full shape: an http(s) url or null, and a boolean enabled */
export function isValidTimerFeedShape(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const { url, enabled } = value as { url?: unknown; enabled?: unknown };
  if (typeof enabled !== 'boolean') return false;
  if (url === null) return enabled === false;
  return typeof url === 'string' && isFeedUrl(url) && url === url.trim();
}

/** The address currently shown on the connected screens, or null when sharing is off */
export function activeFeedUrl(settings: { timerFeed?: TimerFeedSettings }): string | null {
  const feed = settings.timerFeed;
  return feed?.enabled && feed.url ? feed.url : null;
}

/** Whether an auto-start payload has the full shape: a boolean enabled and an HH:mm time */
export function isValidAutoStartSettings(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const { enabled, time } = value as { enabled?: unknown; time?: unknown };
  return typeof enabled === 'boolean' && typeof time === 'string' && isValidAutoStartTime(time);
}

/** Sanitises the auto-start portion of a project file, which may be missing in old projects */
export function sanitiseAutoStart(value: unknown, fallback: AutoStartSettings): AutoStartSettings {
  if (typeof value !== 'object' || value === null) return fallback;

  const { enabled, time } = value as { enabled?: unknown; time?: unknown };
  const parsedTime = typeof time === 'string' && isValidAutoStartTime(time.trim()) ? time.trim() : null;
  return { enabled: parsedTime !== null && enabled === true, time: parsedTime ?? fallback.time };
}
