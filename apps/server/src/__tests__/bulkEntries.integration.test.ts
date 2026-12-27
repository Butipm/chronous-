import { OntimeEvent, ProjectRundownsList, RefetchKey, Rundown } from 'ontime-types';
import { MILLIS_PER_HOUR as HOUR, MILLIS_PER_MINUTE as MIN } from 'ontime-utils';

import { startTestServer, type TestServer } from './testServer.js';

type Refetch = { target: RefetchKey; rundownId?: string };

async function connectRefetchCounter(server: TestServer) {
  const refetches: Refetch[] = [];
  const socket = new WebSocket(server.socketUrl);
  socket.addEventListener('message', (event) => {
    const { tag, payload } = JSON.parse(String(event.data));
    if (tag === 'refetch') refetches.push(payload);
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  onTestFinished(() => socket.close());
  return refetches;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('bulk adding events', { timeout: 15_000 }, () => {
  let server: TestServer;
  let rundownNumber = 0;

  beforeAll(async () => {
    server = await startTestServer();
  });

  afterAll(async () => {
    await server?.stop();
  });

  async function rundownWithFirstEvent() {
    const title = `bulk-${++rundownNumber}`;
    const created: ProjectRundownsList = await (await server.send('POST', '/data/rundowns', { title })).json();
    const rundownId = created.rundowns.find((rundown) => rundown.title === title)!.id;
    const first: OntimeEvent = await (
      await server.send('POST', `/data/rundowns/${rundownId}/entry`, {
        type: 'event',
        title: 'First',
        timeStart: 10 * HOUR,
        duration: HOUR,
      })
    ).json();
    return { rundownId, first };
  }

  test('appends linked events in one change notification', async () => {
    const { rundownId } = await rundownWithFirstEvent();
    const refetches = await connectRefetchCounter(server);
    await wait(50);
    refetches.length = 0;

    const response = await server.send('POST', `/data/rundowns/${rundownId}/entries`, {
      rows: [
        { title: 'One', duration: 30 * MIN, note: 'first note' },
        { title: 'Two', duration: 15 * MIN, note: '' },
      ],
    });

    expect(response.status).toBe(201);
    const body: { entries: OntimeEvent[] } = await response.json();
    expect(body.entries).toHaveLength(2);
    expect(body.entries[0]).toMatchObject({
      title: 'One',
      note: 'first note',
      linkStart: true,
      timeStart: 11 * HOUR,
      timeEnd: 11.5 * HOUR,
    });
    expect(body.entries[1]).toMatchObject({
      title: 'Two',
      linkStart: true,
      timeStart: 11.5 * HOUR,
      timeEnd: 11.75 * HOUR,
    });

    const rundown: Rundown = await (await server.get(`/data/rundowns/${rundownId}`)).json();
    expect(rundown.order.slice(-2)).toStrictEqual(body.entries.map((entry) => entry.id));

    await wait(50);
    expect(refetches.filter((change) => change.target === RefetchKey.Rundown)).toHaveLength(1);
  });

  test('saves nothing and notifies nobody when any row is invalid', async () => {
    const { rundownId } = await rundownWithFirstEvent();
    const refetches = await connectRefetchCounter(server);
    await wait(50);
    refetches.length = 0;

    const response = await server.send('POST', `/data/rundowns/${rundownId}/entries`, {
      rows: [
        { title: 'Good', duration: 5 * MIN, note: '' },
        { title: 'Bad', duration: -5, note: '' },
      ],
    });

    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body.errors).toStrictEqual([{ row: 1, message: 'Duration must be a valid time' }]);

    const rundown: Rundown = await (await server.get(`/data/rundowns/${rundownId}`)).json();
    expect(rundown.order).toHaveLength(1);
    expect(rundown.entries[rundown.order[0]]).toMatchObject({ title: 'First' });

    await wait(100);
    expect(refetches).toHaveLength(0);
  });

  test('rejects a malformed request body without crashing', async () => {
    const { rundownId } = await rundownWithFirstEvent();

    for (const rows of ['not-an-array', null, {}, [{ title: 'ok', duration: 1_000 }, null]]) {
      const response = await server.send('POST', `/data/rundowns/${rundownId}/entries`, { rows });
      expect(response.status).toBe(422);
    }

    const rundown: Rundown = await (await server.get(`/data/rundowns/${rundownId}`)).json();
    expect(rundown.order).toHaveLength(1);
  });

  test('keeps an explicit start as a gap and links the rows after it', async () => {
    const { rundownId } = await rundownWithFirstEvent();

    const response = await server.send('POST', `/data/rundowns/${rundownId}/entries`, {
      rows: [
        { title: 'Gap', duration: 5 * MIN, timeStart: 13 * HOUR, note: '' },
        { title: 'Follow', duration: 5 * MIN, note: '' },
      ],
    });

    expect(response.status).toBe(201);
    const body: { entries: OntimeEvent[] } = await response.json();
    expect(body.entries[0]).toMatchObject({
      title: 'Gap',
      linkStart: false,
      timeStart: 13 * HOUR,
      timeEnd: 13 * HOUR + 5 * MIN,
    });
    expect(body.entries[1]).toMatchObject({
      title: 'Follow',
      linkStart: true,
      timeStart: 13 * HOUR + 5 * MIN,
      timeEnd: 13 * HOUR + 10 * MIN,
    });
  });
});
