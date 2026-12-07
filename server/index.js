import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_NAME = 32;
const MAX_ROOM = 64;
const MAX_MSG = 1000;

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function createApp() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' },
  });

  // In production the server also serves the built React app.
  const dist = path.join(__dirname, '../client/dist');
  app.use(express.static(dist));
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get(/^(?!\/socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

  io.on('connection', (socket) => {
    socket.on('join-room', ({ roomId, name } = {}, ack) => {
      roomId = clean(roomId, MAX_ROOM);
      name = clean(name, MAX_NAME) || 'Guest';
      if (!roomId) return ack?.({ error: 'Room ID is required' });

      socket.data = { roomId, name };
      const peers = [...(io.sockets.adapter.rooms.get(roomId) ?? [])].map((id) => ({
        id,
        name: io.sockets.sockets.get(id)?.data.name ?? 'Guest',
      }));
      socket.join(roomId);
      socket.to(roomId).emit('user-joined', { id: socket.id, name });
      // The newcomer gets the existing peers and sends offers to each (avoids offer glare).
      ack?.({ id: socket.id, peers });
    });

    // Relay SDP offers/answers and ICE candidates to one peer in the same room.
    socket.on('signal', ({ to, data } = {}) => {
      const target = io.sockets.sockets.get(to);
      if (!target || target.data?.roomId !== socket.data?.roomId) return;
      target.emit('signal', { from: socket.id, data });
    });

    socket.on('chat-message', (text) => {
      const { roomId, name } = socket.data ?? {};
      text = clean(text, MAX_MSG);
      if (!roomId || !text) return;
      io.to(roomId).emit('chat-message', { from: socket.id, name, text, at: Date.now() });
    });

    socket.on('media-state', (state = {}) => {
      const { roomId } = socket.data ?? {};
      if (!roomId) return;
      socket.to(roomId).emit('media-state', {
        id: socket.id,
        audio: !!state.audio,
        video: !!state.video,
        screen: !!state.screen,
      });
    });

    socket.on('disconnect', () => {
      const { roomId } = socket.data ?? {};
      if (roomId) socket.to(roomId).emit('user-left', { id: socket.id });
    });
  });

  return httpServer;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3001;
  createApp().listen(port, () => console.log(`Signaling server on http://localhost:${port}`));
}
