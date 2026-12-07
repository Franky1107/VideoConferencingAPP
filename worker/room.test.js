import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unstable_startWorker } from 'wrangler';

// Runs the real Worker + Durable Object locally (workerd) and talks to it over WebSockets.
const next = (ws, type) =>
  new Promise((resolve) => {
    const onMsg = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === type) { ws.removeEventListener('message', onMsg); resolve(m); }
    };
    ws.addEventListener('message', onMsg);
  });

test('room join, signaling relay, chat, state, reactions and leave', async () => {
  const worker = await unstable_startWorker({ config: 'wrangler.jsonc', dev: { server: { port: 0 }, inspector: false } });
  const base = (await worker.url).toString().replace(/^http/, 'ws');
  const connect = (room, name) => {
    const ws = new WebSocket(`${base}ws/${room}?name=${encodeURIComponent(name)}`);
    const welcome = next(ws, 'welcome');
    return { ws, welcome };
  };
  const send = (ws, m) => ws.send(JSON.stringify(m));

  try {
    const a = connect('r1', 'Alice');
    const wa = await a.welcome;
    assert.deepEqual(wa.peers, []);

    const joined = next(a.ws, 'user-joined');
    const b = connect('r1', 'Bob');
    const wb = await b.welcome;
    assert.equal(wb.peers.length, 1);
    assert.equal(wb.peers[0].name, 'Alice');
    assert.equal((await joined).name, 'Bob');

    const sig = next(a.ws, 'signal');
    send(b.ws, { type: 'signal', to: wa.id, data: { sdp: 'x' } });
    assert.deepEqual(await sig, { type: 'signal', from: wb.id, data: { sdp: 'x' } });

    // Another room is isolated: Eve cannot signal Alice.
    const eve = connect('other', 'Eve');
    await eve.welcome;
    let leaked = false;
    a.ws.addEventListener('message', (e) => { if (JSON.parse(e.data).from === 'nope') leaked = true; });
    send(eve.ws, { type: 'signal', to: wa.id, data: 'x' });

    const chat = next(a.ws, 'chat');
    send(b.ws, { type: 'chat', text: '  hello  ' });
    const c = await chat;
    assert.equal(c.text, 'hello');
    assert.equal(c.name, 'Bob');

    const st = next(a.ws, 'state');
    send(b.ws, { type: 'state', state: { audio: false, video: true, hand: true } });
    assert.deepEqual((await st).state, { audio: false, video: true, screen: false, hand: true });

    const r = next(a.ws, 'reaction');
    send(b.ws, { type: 'reaction', emoji: '<script>' }); // rejected
    send(b.ws, { type: 'reaction', emoji: '🎉' });
    assert.equal((await r).emoji, '🎉');

    // A late joiner sees Bob's latest state.
    const c2 = connect('r1', 'Carol');
    const wc = await c2.welcome;
    assert.equal(wc.peers.find((p) => p.name === 'Bob').state.hand, true);

    const left = next(a.ws, 'user-left');
    b.ws.close();
    assert.equal((await left).id, wb.id);
    assert.equal(leaked, false);

    for (const s of [a.ws, eve.ws, c2.ws]) s.close();
  } finally {
    await worker.dispose();
  }
});
