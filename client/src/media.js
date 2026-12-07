/** Get camera + mic, falling back gracefully when one is missing or blocked. */
export async function getLocalStream(camId, micId) {
  const video = camId ? { deviceId: { exact: camId } } : true;
  const audio = micId ? { deviceId: { exact: micId } } : true;
  for (const c of [{ video, audio }, { audio }, { video }]) {
    try { return await navigator.mediaDevices.getUserMedia(c); } catch {}
  }
  return new MediaStream();
}

/** Thin JSON wrapper around the room WebSocket served by the Cloudflare Worker. */
export function connectRoom(roomId, name) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws/${encodeURIComponent(roomId)}?name=${encodeURIComponent(name)}`);
  const handlers = {};
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    handlers[m.type]?.(m);
  };
  // shortcut: no auto-reconnect; a dropped socket ends the call. Add backoff reconnect if users report drops.
  ws.onclose = () => handlers.close?.();
  return {
    on: (type, fn) => { handlers[type] = fn; },
    send: (m) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m)),
    close: () => { handlers.close = null; ws.close(); },
  };
}
