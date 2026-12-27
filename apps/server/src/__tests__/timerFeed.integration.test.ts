import { startTestServer } from './testServer.js';

// each start loads the full server module graph, which takes a few seconds on slower machines
describe('timer feed settings', { timeout: 15_000 }, () => {
  test('the saved feed address and sharing state survive a restart', async () => {
    const firstRun = await startTestServer();
    onTestFinished(() => firstRun.stop());

    const response = await firstRun.send('POST', '/data/settings/timer-feed', {
      url: 'http://192.168.1.20:5505/',
      enabled: true,
    });
    expect(response.status).toBe(200);
    expect((await response.json()).timerFeed).toEqual({ url: 'http://192.168.1.20:5505/', enabled: true });
    await firstRun.stop();

    const secondRun = await startTestServer();
    onTestFinished(() => secondRun.stop());
    const restored = await (await secondRun.get('/data/settings')).json();
    expect(restored.timerFeed).toEqual({ url: 'http://192.168.1.20:5505/', enabled: true });
  });

  test('turning sharing off keeps the saved address and clearing removes it', async () => {
    const server = await startTestServer();
    onTestFinished(() => server.stop());

    await server.send('POST', '/data/settings/timer-feed', { url: 'http://localhost:5505/', enabled: true });
    const off = await server.send('POST', '/data/settings/timer-feed', {
      url: 'http://localhost:5505/',
      enabled: false,
    });
    expect(off.status).toBe(200);
    expect((await off.json()).timerFeed).toEqual({ url: 'http://localhost:5505/', enabled: false });

    const cleared = await server.send('POST', '/data/settings/timer-feed', { url: null, enabled: false });
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).timerFeed).toEqual({ url: null, enabled: false });
  });

  test('rejects an invalid feed address without saving', async () => {
    const server = await startTestServer();
    onTestFinished(() => server.stop());
    const before = (await (await server.get('/data/settings')).json()).timerFeed;

    const response = await server.send('POST', '/data/settings/timer-feed', {
      url: 'javascript:alert(1)',
      enabled: true,
    });
    expect(response.status).toBe(422);

    const after = (await (await server.get('/data/settings')).json()).timerFeed;
    expect(after).toEqual(before);
  });

  test('saving the rest of the settings without a feed keeps the saved feed', async () => {
    const server = await startTestServer();
    onTestFinished(() => server.stop());

    await server.send('POST', '/data/settings/timer-feed', { url: 'http://10.0.0.4:8080/', enabled: true });
    const response = await server.send('POST', '/data/settings', {
      editorKey: null,
      operatorKey: null,
      timeFormat: '12',
      language: 'en',
      auxTimerNames: ['', '', ''],
    });
    expect(response.status).toBe(200);
    const settings = await (await server.get('/data/settings')).json();
    expect(settings.timeFormat).toBe('12');
    expect(settings.timerFeed).toEqual({ url: 'http://10.0.0.4:8080/', enabled: true });
  });

  test('saving settings with a feed stores the trimmed, normalised address', async () => {
    const server = await startTestServer();
    onTestFinished(() => server.stop());
    const current = await (await server.get('/data/settings')).json();

    const response = await server.send('POST', '/data/settings', {
      ...current,
      timerFeed: { url: ' http://10.0.0.8:8080/timer ', enabled: true },
    });
    expect(response.status).toBe(200);
    expect((await response.json()).timerFeed).toEqual({ url: 'http://10.0.0.8:8080/timer', enabled: true });
  });

  test('rejects a malformed timer feed in settings without saving', async () => {
    const server = await startTestServer();
    onTestFinished(() => server.stop());
    const current = await (await server.get('/data/settings')).json();
    const before = current.timerFeed;

    const missingEnabled = await server.send('POST', '/data/settings', {
      ...current,
      timerFeed: { url: 'http://10.0.0.8:8080/' },
    });
    expect(missingEnabled.status).toBe(422);

    const enabledWithoutUrl = await server.send('POST', '/data/settings', {
      ...current,
      timerFeed: { url: null, enabled: true },
    });
    expect(enabledWithoutUrl.status).toBe(422);

    const badProtocol = await server.send('POST', '/data/settings', {
      ...current,
      timerFeed: { url: 'javascript:alert(1)', enabled: true },
    });
    expect(badProtocol.status).toBe(422);

    const after = (await (await server.get('/data/settings')).json()).timerFeed;
    expect(after).toEqual(before);
  });
});
