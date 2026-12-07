import { DurableObject } from 'cloudflare:workers';

const MAX_NAME = 32;
const MAX_ROOM = 64;
const MAX_MSG = 1000;
const MAX_FRAME = 64 * 1024; // SDP offers are ~5-15 KB; anything larger is abuse
const MAX_PEERS = 8; // mesh topology: every peer uploads to every other peer
const EMOJIS = new Set(['👍', '👏', '😂', '❤️', '🎉', '😮']);

export const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** One instance per room. Holds every WebSocket in the room and relays messages between them. */
export class Room extends DurableObject {
  async fetch(request) {
    const name = clean(new URL(request.url).searchParams.get('name'), MAX_NAME) || 'Guest';
    const [client, server] = Object.values(new WebSocketPair());
    const others = this.ctx.getWebSockets();

    // Hibernation API: the object can sleep between messages without dropping sockets.
    this.ctx.acceptWebSocket(server);
    if (others.length >= MAX_PEERS) {
      server.send(JSON.stringify({ type: 'error', message: `Room is full (max ${MAX_PEERS})` }));
      server.close(1008, 'Room full');
      return new Response(null, { status: 101, webSocket: client });
    }

    const me = { id: crypto.randomUUID(), name, state: { audio: true, video: true, screen: false, hand: false } };
    server.serializeAttachment(me);
    // The newcomer gets the existing peers and sends offers to each (avoids offer glare).
    server.send(JSON.stringify({ type: 'welcome', id: me.id, peers: others.map((ws) => ws.deserializeAttachment()) }));
    this.broadcast({ type: 'user-joined', ...me }, server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_FRAME) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const me = ws.deserializeAttachment();
    if (!me || !msg) return;

    switch (msg.type) {
      case 'signal': {
        const target = this.ctx.getWebSockets().find((s) => s.deserializeAttachment()?.id === msg.to);
        target?.send(JSON.stringify({ type: 'signal', from: me.id, data: msg.data }));
        break;
      }
      case 'chat': {
        const text = clean(msg.text, MAX_MSG);
        if (text) this.broadcast({ type: 'chat', from: me.id, name: me.name, text, at: Date.now() });
        break;
      }
      case 'state': {
        const s = msg.state ?? {};
        me.state = { audio: !!s.audio, video: !!s.video, screen: !!s.screen, hand: !!s.hand };
        ws.serializeAttachment(me);
        this.broadcast({ type: 'state', id: me.id, state: me.state }, ws);
        break;
      }
      case 'reaction':
        if (EMOJIS.has(msg.emoji)) this.broadcast({ type: 'reaction', from: me.id, emoji: msg.emoji });
        break;
    }
  }

  webSocketClose(ws) { this.leave(ws); }
  webSocketError(ws) { this.leave(ws); }

  leave(ws) {
    const me = ws.deserializeAttachment();
    if (me) this.broadcast({ type: 'user-left', id: me.id }, ws);
    try { ws.close(); } catch {}
  }

  broadcast(msg, except) {
    const data = JSON.stringify(msg);
    for (const s of this.ctx.getWebSockets()) {
      if (s === except || !s.deserializeAttachment()) continue;
      try { s.send(data); } catch {}
    }
  }
}

export default {
  async fetch(request, env) {
    const match = new URL(request.url).pathname.match(/^\/ws\/([^/]+)$/);
    if (!match) return env.ASSETS.fetch(request);
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    let room;
    try { room = clean(decodeURIComponent(match[1]), MAX_ROOM); } catch {}
    if (!room) return new Response('Room ID is required', { status: 400 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  },
};
