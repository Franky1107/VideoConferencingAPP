# MeetUp — Video Conferencing App

A real-time video conferencing platform built with **WebRTC**, **Node.js**, **Socket.io** and **React**.

## Features

- Multi-party video and audio calls (peer-to-peer WebRTC mesh)
- Screen sharing (switches tracks with `replaceTrack`, so no renegotiation is needed)
- Real-time room chat over Socket.io
- Mute and camera toggles, with their state shown to everyone in the room
- Shareable room links (`?room=<id>`)
- Works without a camera or mic (falls back to audio-only or receive-only)
- Responsive layout for desktop and mobile

## Architecture

```
 React client ──(Socket.io: join, offer/answer/ICE, chat)──▶ Node.js signaling server
      │                                                         (Express + Socket.io)
      └──────────── WebRTC media (peer-to-peer, STUN) ─────────▶ other React clients
```

- **Signaling:** the server only relays SDP offers, answers and ICE candidates between peers in the same room. Media never passes through it.
- **Glare-free setup:** a new user receives the list of current peers and sends the offers. Existing peers only answer.
- **Low latency:** audio and video flow directly between browsers over WebRTC (UDP), with ICE candidates queued until the remote description is ready.

## Tech stack

| Layer     | Tech                                |
|-----------|-------------------------------------|
| Frontend  | React 18, Vite, socket.io-client    |
| Backend   | Node.js, Express, Socket.io         |
| Real-time | WebRTC (RTCPeerConnection, getUserMedia, getDisplayMedia) |
| Testing   | node:test (signaling server)        |

## Getting started

```bash
git clone https://github.com/Franky1107/VideoConferencingAPP.git
cd VideoConferencingAPP
npm install          # installs server and client dependencies
```

**Development** (two terminals):

```bash
npm run dev:server   # signaling server on http://localhost:3001
npm run dev:client   # React app on http://localhost:5173
```

Open http://localhost:5173 in two browser tabs, use the same room ID, and you're in a call.

**Production** (one server serves the built app):

```bash
npm run build
npm start            # http://localhost:3001
```

**Tests:**

```bash
npm test
```

## Project structure

```
server/
  index.js        Express + Socket.io signaling server (rooms, signal relay, chat)
  index.test.js   Integration test for join, relay, chat and leave
client/
  src/App.jsx     Lobby: name and room ID
  src/Room.jsx    WebRTC peer connections, media controls, screen sharing
  src/Chat.jsx    Chat panel
```

## Deployment notes

- Browsers allow camera and mic access only on **HTTPS** or `localhost`.
- Set `PORT` and, if the client is hosted elsewhere, `CLIENT_ORIGIN` for CORS.
- Only public STUN servers are configured. Users behind strict NATs or firewalls need a **TURN** server (for example coturn), added to `ICE` in `client/src/Room.jsx`.
- A mesh topology works well for small groups (about 2–6 people). Larger rooms would need an SFU such as mediasoup or LiveKit.
