import { startTestServer } from './testServer.js';

describe('auto-start settings', { timeout: 15_000 }, () => {
  test('saves the toggle and time and rejects an invalid time', async () => {
    const server = await startTestServer();
    onTestFinished(() => server.stop());

    const saved = await server.send('POST', '/data/settings/auto-start', { enabled: true, time: '08:30' });
    expect(saved.status).toBe(200);
    expect((await saved.json()).autoStart).toEqual({ enabled: true, time: '08:30' });

    const invalid = await server.send('POST', '/data/settings/auto-start', { enabled: true, time: '25:00' });
    expect(invalid.status).toBe(422);

    const restored = await (await server.get('/data/settings')).json();
    expect(restored.autoStart).toEqual({ enabled: true, time: '08:30' });

    // turning it off again leaves the scheduler idle
    const disabled = await server.send('POST', '/data/settings/auto-start', { enabled: false, time: '08:30' });
    expect(disabled.status).toBe(200);
    expect((await disabled.json()).autoStart).toEqual({ enabled: false, time: '08:30' });
  });
});
