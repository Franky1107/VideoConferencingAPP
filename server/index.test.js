import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { createApp } from './index.js';

const once = (s, ev) => new Promise((r) => s.once(ev, r));
const join = (s, payload) => new Promise((r) => s.emit('join-room', payload, r));

test('room join, signaling relay, chat and leave', async () => {
  const server = createApp();
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  const a = connect(url);
  const b = connect(url);
  const outsider = connect(url);

  try {
    assert.deepEqual(await join(a, { roomId: ' ' }), { error: 'Room ID is required' });

    const ackA = await join(a, { roomId: 'r1', name: 'Alice' });
    assert.deepEqual(ackA.peers, []);

    const joined = once(a, 'user-joined');
    const ackB = await join(b, { roomId: 'r1', name: 'Bob' });
    assert.deepEqual(ackB.peers, [{ id: a.id, name: 'Alice' }]);
    assert.deepEqual(await joined, { id: b.id, name: 'Bob' });

    const sig = once(a, 'signal');
    b.emit('signal', { to: a.id, data: { type: 'offer' } });
    assert.deepEqual(await sig, { from: b.id, data: { type: 'offer' } });

    // A socket outside the room cannot signal into it.
    await join(outsider, { roomId: 'other', name: 'Eve' });
    let leaked = false;
    a.once('signal', () => (leaked = true));
    outsider.emit('signal', { to: a.id, data: 'x' });
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(leaked, false);

    const chat = once(a, 'chat-message');
    b.emit('chat-message', '  hello  ');
    const msg = await chat;
    assert.equal(msg.text, 'hello');
    assert.equal(msg.name, 'Bob');

    const left = once(a, 'user-left');
    const bId = b.id;
    b.disconnect();
    assert.deepEqual(await left, { id: bId });
  } finally {
    a.disconnect();
    outsider.disconnect();
    io_close(server);
  }
});

function io_close(server) {
  server.closeAllConnections?.();
  server.close();
}
