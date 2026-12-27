import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { IoCheckmark, IoClose, IoCreateOutline, IoLink } from 'react-icons/io5';

import { cx } from '../../utils/styleUtils';
import IconButton from '../buttons/IconButton';
import YoutubeFeedPlayer from './YoutubeFeedPlayer';
import { parseYoutubeVideoId } from './youtubePlayer';

import './UrlFeedOverlay.scss';

type StoredFeed = { url: string | null; enabled: boolean };

function readStoredFeed(storageKey: string): StoredFeed | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredFeed>;
      if (parsed && (typeof parsed.url === 'string' || parsed.url === null) && typeof parsed.enabled === 'boolean') {
        const url = typeof parsed.url === 'string' ? parsed.url : null;
        return { url, enabled: url !== null && parsed.enabled };
      }
    } catch {
      // older versions stored the address on its own
    }
    return { url: raw, enabled: true };
  } catch {
    return null;
  }
}

function writeStoredFeed(storageKey: string, feed: StoredFeed) {
  try {
    if (feed.url) {
      localStorage.setItem(storageKey, JSON.stringify(feed));
    } else {
      localStorage.removeItem(storageKey);
    }
  } catch {
    // Storage may be unavailable (private window, disabled cookies) - the feed still
    // works for the current session, it just will not survive a reload
  }
}

/**
 * Builds a YouTube embed URL that actually autoplays. Browsers only allow autoplay when
 * the video starts muted (no exceptions for an iframe's allow="autoplay" attribute alone) -
 * operators who want sound can unmute from the player's own controls. playsinline stops a
 * mobile browser from hijacking it into a native fullscreen player instead of playing in
 * place. This works the same for a live stream's video ID as for an uploaded video - YouTube
 * detects it is live server-side, there is no separate "live" embed param needed.
 */
function toYoutubeEmbedUrl(videoId: string): string {
  return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1`;
}

/**
 * Normalises share-style URLs (eg a YouTube watch/share link) to their embeddable form.
 * Anything we do not recognise is passed through unchanged, which covers local tools
 * like FreeShow or ProPresenter's web output that already serve a plain embeddable page.
 */
export function toEmbeddableUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    if (url.hostname === 'youtu.be') {
      const id = url.pathname.slice(1);
      if (id) return toYoutubeEmbedUrl(id);
    }
    if (url.hostname.endsWith('youtube.com')) {
      if (url.pathname === '/watch') {
        const id = url.searchParams.get('v');
        if (id) return toYoutubeEmbedUrl(id);
      }
      // live stream share links look like youtube.com/live/VIDEO_ID - same video ID,
      // just a different path, so the same /embed/ form plays it
      const liveVideoMatch = url.pathname.match(/^\/live\/([^/?]+)/);
      if (liveVideoMatch) return toYoutubeEmbedUrl(liveVideoMatch[1]);
      // "watch whatever this channel is currently streaming" - youtube.com/channel/ID/live -
      // YouTube has a dedicated embed form for this since there is no single video ID to
      // resolve to until the stream starts. A @handle/live URL cannot be resolved the same
      // way without a YouTube Data API lookup, so it is left as an unrecognised passthrough.
      const channelLiveMatch = url.pathname.match(/^\/channel\/([^/]+)\/live/);
      if (channelLiveMatch) {
        return `https://www.youtube.com/embed/live_stream?channel=${channelLiveMatch[1]}&autoplay=1&mute=1&playsinline=1`;
      }
    }
    return url.href;
  } catch {
    return rawUrl;
  }
}

/** Local tools and private-network addresses, reached over plain http rather than https */
function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '::1') return true;
  if (host.includes(':')) {
    // IPv6 unique local (fc00::/7) and link-local (fe80::/10)
    return /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
  }
  const parts = host.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return false;
  const [a, b] = parts.map(Number);
  return (
    a === 127 || // loopback
    a === 10 || // private
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 168) || // private
    (a === 169 && b === 254) // link-local
  );
}

function defaultProtocol(value: string): 'http:' | 'https:' {
  try {
    const { hostname } = new URL(`http://${value}`);
    return isLocalHostname(hostname) ? 'http:' : 'https:';
  } catch {
    return 'https:';
  }
}

export function normaliseInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `${defaultProtocol(trimmed)}//${trimmed}`;
  try {
    return new URL(withProtocol).href;
  } catch {
    return null;
  }
}

interface UrlFeedOverlayProps {
  /** The URL currently shared, or null when sharing is off */
  feedUrl: string | null;
  /** Called with a URL to share it, or null to stop sharing. Stopping keeps the saved address */
  onFeedChange: (url: string | null) => void;
  /** Saved address kept in the input while sharing is off. Omit to keep it in localStorage with storageKey */
  savedUrl?: string | null;
  /** Called when the saved address is set or cleared (null). Required when savedUrl is controlled */
  onSavedUrlChange?: (url: string | null) => void;
  /** Keeps each local view's saved address independent (eg Countdown remembers its own) across reloads.
   *  Omit when the address is persisted elsewhere (eg shared server settings) */
  storageKey?: string;
  className?: string;
  /** Shrinks the trigger icon - useful once a feed is active and every pixel above it counts */
  size?: 'small' | 'medium';
}

/**
 * A click-revealed control that lets an operator push any URL (FreeShow, ProPresenter's
 * web output, a YouTube video, etc.) onto this screen as a live preview, alongside the
 * running timer/clock. Intended for a confidence monitor / second-screen setup where
 * whoever is watching this display also needs to see what the audience-facing output is
 * showing - feed it FreeShow, ProPresenter, or a video, and whoever's looking sees both
 * the time and the content at once.
 *
 * Sharing on/off is separate from the saved address: stopping keeps the address in the
 * input and one click shares it again; only Clear removes it.
 *
 * Click, not hover, opens the box: hover reveal was fragile in practice - moving the
 * mouse from the icon down into the input crossed a dead zone (the gap between them) that
 * fired mouseleave and unmounted the box before a click or keystroke could land there, and
 * re-hovering the icon after a click often did not fire a fresh mouseenter at all if the
 * pointer had not actually moved since the click. A click is a discrete event regardless of
 * where the pointer has been, so it does not have either problem.
 */
export default function UrlFeedOverlay({
  feedUrl,
  onFeedChange,
  savedUrl,
  onSavedUrlChange,
  storageKey,
  className,
  size = 'medium',
}: UrlFeedOverlayProps) {
  const isAddressControlled = savedUrl !== undefined || onSavedUrlChange !== undefined;
  const [storedAddress, setStoredAddress] = useState<string | null>(() =>
    isAddressControlled || !storageKey ? null : (readStoredFeed(storageKey)?.url ?? null),
  );
  const address = isAddressControlled ? (savedUrl ?? null) : storedAddress;
  const [isExpanded, setIsExpanded] = useState(false);
  const [draftUrl, setDraftUrl] = useState(address ?? '');
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // restores the address and sharing state kept locally by views that do not use shared server state
  useEffect(() => {
    if (isAddressControlled || !storageKey) return;
    const stored = readStoredFeed(storageKey);
    if (!stored) return;
    setStoredAddress(stored.url);
    if (stored.enabled && stored.url && !feedUrl) {
      onFeedChange(stored.url);
    }
    // only on mount - this restores the previously shared address after a reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keeps the input in step with address changes made elsewhere (other screens, settings load)
  useEffect(() => {
    if (isExpanded) return;
    setDraftUrl(address ?? '');
    setError(null);
  }, [address, isExpanded]);

  // auto-hide the box after 5s of no activity (no typing) - keeps it from lingering over
  // the view once the operator has stepped away, without needing them to keep hovering it
  useEffect(() => {
    if (!isExpanded) return undefined;
    const timeoutId = window.setTimeout(() => setIsExpanded(false), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [isExpanded, draftUrl]);

  // close on a click outside the box, and on Escape - standard dropdown behaviour
  useEffect(() => {
    if (!isExpanded) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsExpanded(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsExpanded(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExpanded]);

  const persistLocal = useCallback(
    (next: StoredFeed) => {
      if (isAddressControlled) return;
      setStoredAddress(next.url);
      if (storageKey) writeStoredFeed(storageKey, next);
    },
    [isAddressControlled, storageKey],
  );

  const saveAddress = useCallback(
    (url: string) => {
      if (onSavedUrlChange) {
        onSavedUrlChange(url);
      } else {
        persistLocal({ url, enabled: true });
        onFeedChange(url);
      }
    },
    [onFeedChange, onSavedUrlChange, persistLocal],
  );

  const clearAddress = useCallback(() => {
    if (onSavedUrlChange) {
      onSavedUrlChange(null);
    } else {
      persistLocal({ url: null, enabled: false });
      onFeedChange(null);
    }
    setDraftUrl('');
    setError(null);
    setIsExpanded(false);
  }, [onFeedChange, onSavedUrlChange, persistLocal]);

  const handleToggleSharing = useCallback(() => {
    if (feedUrl) {
      // stop sharing; the saved address stays in the input so it can be shared again
      persistLocal({ url: address, enabled: false });
      onFeedChange(null);
      setDraftUrl(address ?? '');
      setError(null);
      setIsExpanded(true);
      return;
    }
    if (address) {
      // one click puts the saved address back on air
      persistLocal({ url: address, enabled: true });
      onFeedChange(address);
      setIsExpanded(false);
      return;
    }
    setDraftUrl('');
    setError(null);
    setIsExpanded((current) => !current);
  }, [address, feedUrl, onFeedChange, persistLocal]);

  const handleOpenPanel = useCallback(() => {
    setDraftUrl(address ?? '');
    setError(null);
    setIsExpanded((current) => !current);
  }, [address]);

  const handleSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      const normalised = normaliseInput(draftUrl);
      if (!normalised) {
        setError('That is not a valid URL');
        return;
      }
      setError(null);
      saveAddress(normalised);
      setIsExpanded(false);
    },
    [draftUrl, saveAddress],
  );

  const isSharing = feedUrl !== null;

  return (
    <div ref={containerRef} className={cx(['url-feed-overlay', isExpanded && 'url-feed-overlay--expanded', className])}>
      <IconButton
        type='button'
        aria-label={isSharing ? 'Stop sharing the feed' : address ? 'Share the feed' : 'Set the feed URL'}
        title={
          isSharing
            ? 'Click to stop sharing the feed (the saved address is kept)'
            : address
              ? 'Click to share the saved feed address again'
              : 'Show a feed (FreeShow, ProPresenter, YouTube) on this screen'
        }
        variant={isSharing ? 'primary' : 'subtle-white'}
        size={size}
        className='url-feed-overlay__handle'
        onClick={handleToggleSharing}
      >
        <IoLink />
      </IconButton>

      {address && (
        <IconButton
          type='button'
          aria-label='Edit feed address'
          title='Edit or clear the saved feed address'
          variant='subtle-white'
          size={size}
          className='url-feed-overlay__edit'
          onClick={handleOpenPanel}
        >
          <IoCreateOutline />
        </IconButton>
      )}

      {isExpanded && (
        <form className='url-feed-overlay__panel' onSubmit={handleSubmit}>
          <input
            type='text'
            className='url-feed-overlay__input'
            placeholder='Paste a URL to show here (FreeShow, ProPresenter output, YouTube...)'
            value={draftUrl}
            onChange={(event) => {
              setDraftUrl(event.target.value);
              if (error) setError(null);
            }}
            aria-invalid={error ? true : undefined}
            autoFocus
          />
          <IconButton type='submit' aria-label='Share feed' title='Share this address' variant='primary' size='medium'>
            <IoCheckmark />
          </IconButton>
          {address && (
            <IconButton
              type='button'
              aria-label='Clear feed address'
              title='Clear the saved address'
              variant='subtle-destructive'
              size='medium'
              onClick={clearAddress}
            >
              <IoClose />
            </IconButton>
          )}
          {error && (
            <span className='url-feed-overlay__error' role='alert'>
              {error}
            </span>
          )}
        </form>
      )}
    </div>
  );
}

// Electron only (webviewTag: true in main.js's webPreferences) - window.ipcRenderer's
// presence is the same Electron-detection signal used throughout the client,
// see useElectronEvent.ts. A plain <iframe> can't be made to show most real
// websites (X-Frame-Options/CSP frame-ancestors is a hard browser security
// boundary, not something fixable client-side); <webview> runs the fed page
// in its own separate process/guest frame instead of embedding it in this
// page's DOM, which isn't subject to that same restriction. Only available
// in the desktop app - the browser/phone QR-remote-control case still gets
// the iframe below, same restriction as before.
const isElectron = typeof window.ipcRenderer !== 'undefined';

export function FeedFrame({ url, className }: { url: string; className?: string }) {
  const embeddableUrl = toEmbeddableUrl(url);

  if (isElectron) {
    return <webview className={cx(['feed-frame', className])} src={embeddableUrl} allowpopups />;
  }

  // YouTube gets the API player so a stalled live stream can be nudged back to
  // life; anything else stays a plain iframe. See YoutubeFeedPlayer.
  if (parseYoutubeVideoId(embeddableUrl)) {
    return <YoutubeFeedPlayer url={embeddableUrl} className={className} />;
  }

  return (
    <iframe
      className={cx(['feed-frame', className])}
      src={embeddableUrl}
      title='Fed content'
      allow='autoplay; encrypted-media; fullscreen'
      allowFullScreen
    />
  );
}
