import { useEffect, useRef, useState } from 'react';
import Chat from './Chat.jsx';
import { connectRoom } from './media.js';

const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
const EMOJIS = ['👍', '👏', '😂', '❤️', '🎉', '😮'];

const videoSender = (pc) => pc.getTransceivers().find((t) => t.receiver.track?.kind === 'video')?.sender;

function Video({ stream, muted, label, off, speaking, hand, reactions = [] }) {
  const ref = useRef();
  useEffect(() => { if (ref.current) ref.current.srcObject = stream ?? null; }, [stream]);
  return (
    <div className={`tile ${speaking ? 'speaking' : ''}`}>
      <video ref={ref} autoPlay playsInline muted={muted} className={off ? 'hidden' : ''} />
      {off && <div className="avatar">{label[0]?.toUpperCase()}</div>}
      {hand && <span className="hand" aria-label="Hand raised">✋</span>}
      {reactions.map((r) => <span key={r.key} className="reaction" aria-hidden="true">{r.emoji}</span>)}
      <span className="label">{label}</span>
    </div>
  );
}

/** Returns the id of whoever is loudest right now (above a small threshold), or null. */
function useActiveSpeaker(entries) {
  const [speaker, setSpeaker] = useState(null);
  const key = entries.map(([id, s]) => `${id}:${s?.id}:${s?.getAudioTracks().length ?? 0}`).join('|');
  useEffect(() => {
    const live = entries.filter(([, s]) => s?.getAudioTracks().length);
    if (!live.length) return setSpeaker(null);
    const ctx = new AudioContext();
    ctx.resume().catch(() => {});
    const meters = live.map(([id, s]) => {
      const a = ctx.createAnalyser();
      a.fftSize = 512;
      ctx.createMediaStreamSource(s).connect(a);
      return [id, a];
    });
    const buf = new Uint8Array(512);
    const timer = setInterval(() => {
      let best = null;
      let max = 0.03;
      for (const [id, a] of meters) {
        a.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const rms = Math.sqrt(sum / buf.length);
        if (rms > max) { max = rms; best = id; }
      }
      setSpeaker(best);
    }, 300);
    return () => { clearInterval(timer); ctx.close(); };
  }, [key]);
  return speaker;
}

export default function Room({ roomId, name, stream, onLeave }) {
  const socketRef = useRef();
  const peersRef = useRef(new Map()); // id -> { pc, pending: RTCIceCandidate[], remote?: MediaStream }
  const localRef = useRef(stream);
  const screenRef = useRef(null);
  const handRef = useRef(false);
  const recRef = useRef(null);

  const [myId, setMyId] = useState(null);
  const [peers, setPeers] = useState({}); // id -> { name, stream, state }
  const [audioOn, setAudioOn] = useState(() => !!stream.getAudioTracks()[0]?.enabled);
  const [videoOn, setVideoOn] = useState(() => !!stream.getVideoTracks()[0]?.enabled);
  const [sharing, setSharing] = useState(false);
  const [hand, setHand] = useState(false);
  const [recording, setRecording] = useState(false);
  const [messages, setMessages] = useState([]);
  const [unread, setUnread] = useState(0);
  const [panel, setPanel] = useState('chat'); // 'chat' | 'people' | null
  const [reactions, setReactions] = useState([]); // { key, from, emoji }
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [error, setError] = useState('');
  const panelRef = useRef(panel);
  panelRef.current = panel;

  const updatePeer = (id, patch) =>
    setPeers((p) => ({ ...p, [id]: { ...p[id], ...patch, state: { ...p[id]?.state, ...patch.state } } }));

  // Read live track state (not React state) so callbacks never send stale values.
  const sendState = () => {
    const s = localRef.current;
    socketRef.current?.send({
      type: 'state',
      state: {
        audio: !!s.getAudioTracks()[0]?.enabled,
        video: !!screenRef.current || !!s.getVideoTracks()[0]?.enabled,
        screen: !!screenRef.current,
        hand: handRef.current,
      },
    });
  };

  useEffect(() => {
    const socket = connectRoom(roomId, name);
    socketRef.current = socket;
    const send = (to, data) => socket.send({ type: 'signal', to, data });

    const createPeer = (id, peerName, initiator, state) => {
      const pc = new RTCPeerConnection(ICE);
      const local = localRef.current;
      local.getTracks().forEach((t) => pc.addTrack(t, local));
      // Negotiate both kinds even without camera/mic, so we still receive theirs and can send a screen later.
      if (!local.getAudioTracks().length) pc.addTransceiver('audio');
      if (!local.getVideoTracks().length) pc.addTransceiver('video');
      if (screenRef.current) videoSender(pc)?.replaceTrack(screenRef.current.getVideoTracks()[0]);

      const entry = { pc, pending: [] };
      pc.onicecandidate = (e) => e.candidate && send(id, { candidate: e.candidate });
      pc.ontrack = (e) => {
        const s = e.streams[0] ?? (entry.remote ??= new MediaStream());
        if (!s.getTracks().includes(e.track)) s.addTrack(e.track);
        updatePeer(id, { stream: s });
      };
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.restartIce(); };

      peersRef.current.set(id, entry);
      updatePeer(id, { name: peerName, state: state ?? { audio: true, video: true } });

      if (initiator) {
        pc.createOffer()
          .then((o) => pc.setLocalDescription(o))
          .then(() => send(id, { sdp: pc.localDescription }))
          .catch(console.error);
      }
      return entry;
    };

    const removePeer = (id) => {
      peersRef.current.get(id)?.pc.close();
      peersRef.current.delete(id);
      setPeers(({ [id]: _, ...rest }) => rest);
    };

    socket.on('welcome', ({ id, peers: existing }) => {
      setMyId(id);
      existing.forEach((p) => createPeer(p.id, p.name, true, p.state));
      sendState();
    });
    socket.on('user-joined', ({ id, name: n, state }) => createPeer(id, n, false, state));
    socket.on('user-left', ({ id }) => removePeer(id));
    socket.on('state', ({ id, state }) => updatePeer(id, { state }));
    socket.on('chat', (m) => {
      setMessages((ms) => [...ms, m]);
      if (panelRef.current !== 'chat') setUnread((n) => n + 1);
    });
    socket.on('reaction', ({ from, emoji }) => {
      const key = crypto.randomUUID();
      setReactions((rs) => [...rs, { key, from, emoji }]);
      setTimeout(() => setReactions((rs) => rs.filter((r) => r.key !== key)), 3000);
    });
    socket.on('error', ({ message }) => setError(message));
    socket.on('close', () => setError((e) => e || 'Disconnected from the server. Leave and join again.'));

    socket.on('signal', async ({ from, data }) => {
      const entry = peersRef.current.get(from) ?? createPeer(from, 'Guest', false);
      const { pc } = entry;
      try {
        if (data.sdp) {
          await pc.setRemoteDescription(data.sdp);
          if (data.sdp.type === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            send(from, { sdp: pc.localDescription });
          }
          for (const c of entry.pending.splice(0)) await pc.addIceCandidate(c);
        } else if (data.candidate) {
          // Candidates can arrive before the remote description; queue them until it is set.
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
          else entry.pending.push(data.candidate);
        }
      } catch (err) {
        console.error('signal error', err);
      }
    });

    return () => {
      socket.close();
      if (recRef.current?.state === 'recording') recRef.current.stop(); // saves what was recorded
      peersRef.current.forEach(({ pc }) => pc.close());
      peersRef.current.clear();
      localRef.current.getTracks().forEach((t) => t.stop());
      screenRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [roomId, name]);

  const toggleTrack = (kind, set) => {
    const track = localRef.current.getTracks().find((t) => t.kind === kind);
    if (!track) return;
    track.enabled = !track.enabled;
    set(track.enabled);
    sendState();
  };

  const setOutgoingVideo = (track) => peersRef.current.forEach(({ pc }) => videoSender(pc)?.replaceTrack(track));

  const stopShare = () => {
    screenRef.current?.getTracks().forEach((t) => t.stop());
    screenRef.current = null;
    setOutgoingVideo(localRef.current.getVideoTracks()[0] ?? null);
    setSharing(false);
    sendState();
  };

  const toggleShare = async () => {
    if (sharing) return stopShare();
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = screen.getVideoTracks()[0];
      track.onended = stopShare; // the browser's own "Stop sharing" button
      screenRef.current = screen;
      setOutgoingVideo(track); // replaceTrack: no renegotiation needed
      setSharing(true);
      sendState();
    } catch { /* picker cancelled */ }
  };

  const toggleHand = () => {
    handRef.current = !handRef.current;
    setHand(handRef.current);
    sendState();
  };

  const react = (emoji) => {
    socketRef.current?.send({ type: 'reaction', emoji });
    setEmojiOpen(false);
  };

  // Records this tab (the whole call view + remote audio) mixed with your own mic, saved as .webm.
  const toggleRecording = async () => {
    if (recRef.current) return recRef.current.stop();
    let display;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true, preferCurrentTab: true, selfBrowserSurface: 'include' });
    } catch { return; }
    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    for (const s of [display, localRef.current]) {
      if (s.getAudioTracks().length) ctx.createMediaStreamSource(s).connect(dest);
    }
    const out = new MediaStream([...display.getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(out, mimeType ? { mimeType } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      display.getTracks().forEach((t) => t.stop());
      ctx.close();
      recRef.current = null;
      setRecording(false);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
      a.download = `meetup-${roomId}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    };
    display.getVideoTracks()[0].onended = () => rec.state !== 'inactive' && rec.stop();
    rec.start(1000);
    recRef.current = rec;
    setRecording(true);
  };

  const openPanel = (p) => {
    setPanel((cur) => (cur === p ? null : p));
    if (p === 'chat') setUnread(0);
  };

  const leave = () => {
    history.replaceState(null, '', location.pathname);
    onLeave();
  };

  const peerList = Object.entries(peers);
  const myStream = sharing ? screenRef.current : localRef.current;
  const speaker = useActiveSpeaker([['me', localRef.current], ...peerList.map(([id, p]) => [id, p.stream])]);
  const reactionsFor = (id) => reactions.filter((r) => r.from === id);
  const flags = (s = {}) => `${s.screen ? ' · sharing' : ''}${s.audio === false ? ' · muted' : ''}`;

  return (
    <div className={`room ${panel ? 'with-panel' : ''}`}>
      <header>
        <strong>Room: {roomId}</strong>
        <span>{peerList.length + 1} in call</span>
        {recording && <span className="rec" role="status">● REC</span>}
        <button className="ghost" onClick={() => navigator.clipboard?.writeText(location.href)}>Copy invite link</button>
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      <section className={`grid n${Math.min(peerList.length + 1, 4)}`}>
        <Video
          stream={myStream}
          muted
          label={`${name} (you)${flags({ screen: sharing, audio: audioOn })}`}
          off={!sharing && !videoOn}
          speaking={speaker === 'me'}
          hand={hand}
          reactions={reactionsFor(myId)}
        />
        {peerList.map(([id, p]) => (
          <Video
            key={id}
            stream={p.stream}
            label={`${p.name}${flags(p.state)}`}
            off={!p.state?.screen && p.state?.video === false}
            speaking={speaker === id}
            hand={p.state?.hand}
            reactions={reactionsFor(id)}
          />
        ))}
      </section>

      <nav className="controls">
        <button onClick={() => toggleTrack('audio', setAudioOn)} className={audioOn ? '' : 'off'} aria-pressed={!audioOn}>{audioOn ? 'Mute' : 'Unmute'}</button>
        <button onClick={() => toggleTrack('video', setVideoOn)} className={videoOn ? '' : 'off'} aria-pressed={!videoOn}>{videoOn ? 'Stop video' : 'Start video'}</button>
        <button onClick={toggleShare} className={sharing ? 'active' : ''} aria-pressed={sharing}>{sharing ? 'Stop sharing' : 'Share screen'}</button>
        <button onClick={toggleHand} className={hand ? 'active' : ''} aria-pressed={hand}>{hand ? 'Lower hand' : 'Raise hand'}</button>
        <div className="emoji-wrap">
          <button onClick={() => setEmojiOpen((o) => !o)} aria-expanded={emojiOpen}>React</button>
          {emojiOpen && (
            <div className="emoji-menu" role="menu">
              {EMOJIS.map((e) => <button key={e} role="menuitem" onClick={() => react(e)} aria-label={`React ${e}`}>{e}</button>)}
            </div>
          )}
        </div>
        <button onClick={toggleRecording} className={recording ? 'off' : ''} aria-pressed={recording}>{recording ? 'Stop recording' : 'Record'}</button>
        <button onClick={() => openPanel('people')} aria-pressed={panel === 'people'}>People ({peerList.length + 1})</button>
        <button onClick={() => openPanel('chat')} aria-pressed={panel === 'chat'}>Chat{unread ? ` (${unread})` : ''}</button>
        <button onClick={leave} className="danger">Leave</button>
      </nav>

      {panel === 'chat' && <Chat messages={messages} selfId={myId} onSend={(text) => socketRef.current?.send({ type: 'chat', text })} />}
      {panel === 'people' && (
        <aside className="chat people">
          <h2>People</h2>
          <ul>
            {[[myId, { name: `${name} (you)`, state: { audio: audioOn, hand, screen: sharing } }], ...peerList].map(([id, p]) => (
              <li key={id ?? 'me'}>
                <span>{p.state?.hand && '✋ '}{p.name}</span>
                <span className="meta">{p.state?.screen ? 'sharing · ' : ''}{p.state?.audio === false ? 'muted' : 'mic on'}</span>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </div>
  );
}
