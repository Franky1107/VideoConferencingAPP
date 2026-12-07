# MeetUp — Video Conferencing App

A real-time video conferencing platform built with **WebRTC**, **React** and **Cloudflare Workers + Durable Objects**. It deploys as a single Cloudflare Worker.

## Features

- **Video and audio calls** for small groups (peer-to-peer WebRTC mesh, up to 8 people)
- **Pre-join screen** with a camera preview, camera and mic pickers, and the option to join muted or with the camera off
- **Screen sharing**, using `replaceTrack` so the connection is never renegotiated
- **Recording**: records the call tab plus your mic in the browser and downloads it as a `.webm` file
- **Room chat**, with an unread count on the Chat button
- **Raise hand**, **emoji reactions** and an **active-speaker highlight**
- **Participant list** showing who is muted, sharing or has a hand raised
- **Shareable room links** (`?room=<id>`)
- Works without a camera or mic (falls back to audio-only or receive-only)

## Architecture

```
               ┌────────────── Cloudflare Worker ──────────────┐
 Browser ──────┤  /          → static React app (Workers Assets) │
   │  ▲   WS   │  /ws/:room  → Durable Object "Room" (1 per room)│
   │  └────────┤     relays offers/answers/ICE, chat, state,     │
   │           │     reactions between that room's WebSockets    │
   │           └─────────────────────────────────────────────────┘
   └──────── WebRTC media (peer-to-peer, STUN) ────────▶ other browsers
```

- **Signaling with Durable Objects:** every room maps to exactly one Durable Object (`idFromName(roomId)`). It holds all of that room's WebSockets, so every participant always reaches the same instance. That's the problem in-memory Socket.io servers have on serverless platforms.
- **WebSocket Hibernation API:** the room can sleep between messages without dropping connections, so idle rooms cost nothing.
- **No offer glare:** a newcomer receives the current peer list and sends every offer. Existing peers only answer.
- **ICE candidate queueing:** candidates that arrive before the remote description is set are held until it is.
- **Media never touches the server:** audio and video flow directly between browsers.
- **Input checks at the edge:** names, room IDs and chat messages are trimmed and length-capped, frames are capped at 64 KB, reactions are allow-listed, and signals only reach peers in the same room.

## Tech stack

| Layer      | Tech |
|------------|------|
| Frontend   | React 18, Vite |
| Realtime   | WebRTC (RTCPeerConnection, getUserMedia, getDisplayMedia), MediaRecorder, Web Audio API |
| Backend    | Cloudflare Workers, Durable Objects (SQLite-backed, free plan), WebSocket Hibernation |
| Tooling    | Wrangler, node:test, Playwright (end-to-end) |

## Run locally

```bash
git clone https://github.com/Franky1107/VideoConferencingAPP.git
cd VideoConferencingAPP
npm install            # installs Wrangler and the client dependencies

npm run preview        # builds the app and serves everything at http://localhost:8787
```

Open http://localhost:8787 in two tabs and join the same room.

For hot reload while editing the UI, run `npm run dev:worker` and `npm run dev:client` in two terminals, then open http://localhost:5173.

```bash
npm test               # runs the real Worker + Durable Object locally and checks the room protocol
```

## Deploy to Cloudflare

**Option A: auto-deploy from GitHub (recommended).** Every push to `main` redeploys.

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Import a repository** and pick this repo.
2. Set the build command to `npm run build` and the deploy command to `npx wrangler deploy`.
3. Deploy. The app goes live at `https://meetup-video.<your-subdomain>.workers.dev`.

**Option B: deploy from your computer.**

```bash
npx wrangler login
npm run deploy
```

## Limits and next steps

- **TURN:** only public STUN servers are configured, so users behind strict NATs or firewalls may not connect. Add a TURN server (for example Cloudflare Realtime TURN) to `ICE` in `client/src/Room.jsx`.
- **Scale:** mesh works for about 2–8 people. Larger rooms need an SFU such as Cloudflare Realtime SFU, LiveKit or mediasoup.
- **Recording** captures the call tab. It needs Chrome or Edge to include remote audio.

## Project structure

```
wrangler.jsonc          Worker, Durable Object binding and static-asset config
worker/src/index.js     Worker router and the Room Durable Object (signaling, chat, state, reactions)
worker/room.test.js     Integration test for the room protocol (runs on workerd)
client/src/App.jsx      Pre-join screen: preview, device pickers, name and room
client/src/Room.jsx     WebRTC peers, controls, screen share, recording, reactions, active speaker
client/src/Chat.jsx     Chat panel
client/src/media.js     getUserMedia fallbacks and the room WebSocket wrapper
```
