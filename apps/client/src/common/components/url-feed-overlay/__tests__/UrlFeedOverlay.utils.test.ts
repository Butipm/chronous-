import { describe, expect, it } from 'vitest';

import { normaliseInput, toEmbeddableUrl } from '../UrlFeedOverlay';

describe('toEmbeddableUrl()', () => {
  it('converts a standard watch URL to an embed URL', () => {
    expect(toEmbeddableUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&mute=1&playsinline=1',
    );
  });

  it('converts a youtu.be share link to an embed URL', () => {
    expect(toEmbeddableUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&mute=1&playsinline=1',
    );
  });

  it('converts a live stream share link (youtube.com/live/ID) the same way a watch link would - same video ID', () => {
    expect(toEmbeddableUrl('https://www.youtube.com/live/jfKfPfyJRdk')).toBe(
      'https://www.youtube.com/embed/jfKfPfyJRdk?autoplay=1&mute=1&playsinline=1',
    );
  });

  it('converts a live stream link with extra query params', () => {
    expect(toEmbeddableUrl('https://www.youtube.com/live/jfKfPfyJRdk?feature=share')).toBe(
      'https://www.youtube.com/embed/jfKfPfyJRdk?autoplay=1&mute=1&playsinline=1',
    );
  });

  it('converts a channel live URL to the dedicated live_stream embed form, since there is no single video ID yet', () => {
    expect(toEmbeddableUrl('https://www.youtube.com/channel/UC123abc/live')).toBe(
      'https://www.youtube.com/embed/live_stream?channel=UC123abc&autoplay=1&mute=1&playsinline=1',
    );
  });

  it('passes a FreeShow/ProPresenter-style local URL through unchanged', () => {
    expect(toEmbeddableUrl('http://192.168.1.90:5505/')).toBe('http://192.168.1.90:5505/');
  });

  it('passes an unrecognised youtube.com path through unchanged (eg a @handle/live URL we cannot resolve client-side)', () => {
    expect(toEmbeddableUrl('https://www.youtube.com/@somechannel/live')).toBe(
      'https://www.youtube.com/@somechannel/live',
    );
  });

  it('falls back to the raw input for an unparsable URL instead of throwing', () => {
    expect(toEmbeddableUrl('not a url')).toBe('not a url');
  });
});

describe('normaliseInput()', () => {
  it('adds https:// to public hosts typed without a protocol', () => {
    expect(normaliseInput('youtube.com/watch?v=dQw4w9WgXcQ')).toBe('https://youtube.com/watch?v=dQw4w9WgXcQ');
    expect(normaliseInput('example.com:8443/page')).toBe('https://example.com:8443/page');
  });

  it('adds http:// to localhost and loopback addresses', () => {
    expect(normaliseInput('localhost')).toBe('http://localhost/');
    expect(normaliseInput('localhost:5505/output')).toBe('http://localhost:5505/output');
    expect(normaliseInput('127.0.0.1:8080')).toBe('http://127.0.0.1:8080/');
    expect(normaliseInput('[::1]:8080')).toBe('http://[::1]:8080/');
  });

  it('adds http:// to private and link-local IPv4 addresses', () => {
    expect(normaliseInput('192.168.1.90:5505/')).toBe('http://192.168.1.90:5505/');
    expect(normaliseInput('10.0.0.5')).toBe('http://10.0.0.5/');
    expect(normaliseInput('172.16.0.1')).toBe('http://172.16.0.1/');
    expect(normaliseInput('172.31.255.254')).toBe('http://172.31.255.254/');
    expect(normaliseInput('169.254.1.10')).toBe('http://169.254.1.10/');
  });

  it('keeps https:// for addresses just outside the private ranges', () => {
    expect(normaliseInput('172.32.0.1')).toBe('https://172.32.0.1/');
    expect(normaliseInput('8.8.8.8')).toBe('https://8.8.8.8/');
  });

  it('keeps an explicit protocol as typed', () => {
    expect(normaliseInput('https://192.168.1.5:5505/')).toBe('https://192.168.1.5:5505/');
    expect(normaliseInput('http://example.com/feed')).toBe('http://example.com/feed');
  });

  it('returns null for empty or unparsable input', () => {
    expect(normaliseInput('   ')).toBeNull();
    expect(normaliseInput('http://')).toBeNull();
  });
});
