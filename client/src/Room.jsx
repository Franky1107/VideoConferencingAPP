import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import Chat from './Chat.jsx';

const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

async function getLocalStream() {
  // Fall back gracefully when a camera or mic is missing or blocked.
  for (const c of [{ video: true, audio: true }, { audio: true }, { video: true }]) {
    try { return await navigator.mediaDevices.getUserMedia(c); } catch {}
  }
  return new MediaStream();
}

function Video({ stream, muted, label, off }) {
  const ref = useRef();
  useEffect(() => { if (ref.current) ref.current.srcObject = stream ?? null; }, [stream]);
  return (
    <div className="tile">
      <video ref={ref} autoPlay playsInline muted={muted} className={off ? 'hidden' : ''} />
      {off && <div className="avatar">{label[0]?.toUpperCase()}</div>}
      <span className="label">{label}</span>
    </div>
  );
}

export default function Room({ roomId, name, onLeave }) {
  const socketRef = useRef();
  const peersRef = useRef(new Map()); // id -> { pc, pending: RTCIceCandidate[] }
  const localRef = useRef();
  const screenRef = useRef(null);

  const [localStream, setLocalStream] = useState(null);
  const [peers, setPeers] = useState({}); // id -> { name, stream, audio, video, screen }
  const [audioOn, setAudioOn] = useState(true);
  const [videoOn, setVideoOn] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [messages, setMessages] = useState([]);
  const [chatOpen, setChatOpen] = useState(true);
  const [error, setError] = useState('');

  const updatePeer = (id, patch) =>
    setPeers((p) => ({ ...p, [id]: { video: true, audio: true, ...p[id], ...patch } }));

  useEffect(() => {
    let cancelled = false;
    const socket = io();
    socketRef.current = socket;

    const send = (to, data) => socket.emit('signal', { to, data });

    const createPeer = (id, peerName, initiator) => {
      const pc = new RTCPeerConnection(ICE);
      const local = localRef.current;
      local.getTracks().forEach((t) => pc.addTrack(t, local));
      // Make sure both kinds are negotiated even if we have no camera/mic, so we still receive theirs
      // and can later send a screen track with replaceTrack.
      if (!local.getAudioTracks().length) pc.addTransceiver('audio');
      if (!local.getVideoTracks().length) pc.addTransceiver('video');
      if (screenRef.current) videoSender(pc)?.replaceTrack(screenRef.current.getVideoTracks()[0]);

      pc.onicecandidate = (e) => e.candidate && send(id, { candidate: e.candidate });
      pc.ontrack = (e) => updatePeer(id, { stream: e.streams[0] ?? new MediaStream([e.track]) });
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') pc.restartIce();
      };

      peersRef.current.set(id, { pc, pending: [] });
      updatePeer(id, { name: peerName });

      if (initiator) {
        pc.createOffer()
          .then((o) => pc.setLocalDescription(o))
          .then(() => send(id, { sdp: pc.localDescription }))
          .catch(console.error);
      }
      return peersRef.current.get(id);
    };

    const removePeer = (id) => {
      peersRef.current.get(id)?.pc.close();
      peersRef.current.delete(id);
      setPeers(({ [id]: _, ...rest }) => rest);
    };

    socket.on('user-joined', ({ id, name: n }) => createPeer(id, n, false));
    socket.on('user-left', ({ id }) => removePeer(id));
    socket.on('media-state', ({ id, ...state }) => updatePeer(id, state));
    socket.on('chat-message', (m) => setMessages((ms) => [...ms, m]));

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

    getLocalStream().then((stream) => {
      if (cancelled) return stream.getTracks().forEach((t) => t.stop());
      localRef.current = stream;
      setLocalStream(stream);
      setAudioOn(stream.getAudioTracks().length > 0);
      setVideoOn(stream.getVideoTracks().length > 0);
      socket.emit('join-room', { roomId, name }, (res) => {
        if (res?.error) return setError(res.error);
        res.peers.forEach((p) => createPeer(p.id, p.name, true));
        socket.emit('media-state', {
          audio: stream.getAudioTracks().length > 0,
          video: stream.getVideoTracks().length > 0,
          screen: false,
        });
      });
    });

    return () => {
      cancelled = true;
      socket.disconnect();
      peersRef.current.forEach(({ pc }) => pc.close());
      peersRef.current.clear();
      localRef.current?.getTracks().forEach((t) => t.stop());
      screenRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [roomId, name]);

  const videoSender = (pc) =>
    pc.getTransceivers().find((t) => t.receiver.track?.kind === 'video')?.sender;

  // Read live track state (not React state) so callbacks like track.onended never send stale values.
  const broadcastState = () => {
    const s = localRef.current;
    socketRef.current?.emit('media-state', {
      audio: !!s?.getAudioTracks()[0]?.enabled,
      video: !!screenRef.current || !!s?.getVideoTracks()[0]?.enabled,
      screen: !!screenRef.current,
    });
  };

  const toggleAudio = () => {
    const track = localRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setAudioOn(track.enabled);
    broadcastState();
  };

  const toggleVideo = () => {
    const track = localRef.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setVideoOn(track.enabled);
    broadcastState();
  };

  const setOutgoingVideo = (track) =>
    peersRef.current.forEach(({ pc }) => videoSender(pc)?.replaceTrack(track));

  const stopShare = () => {
    screenRef.current?.getTracks().forEach((t) => t.stop());
    screenRef.current = null;
    setOutgoingVideo(localRef.current?.getVideoTracks()[0] ?? null);
    setSharing(false);
    broadcastState();
  };

  const toggleShare = async () => {
    if (sharing) return stopShare();
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = screen.getVideoTracks()[0];
      track.onended = stopShare; // user pressed the browser's "Stop sharing"
      screenRef.current = screen;
      setOutgoingVideo(track); // replaceTrack: no renegotiation needed
      setSharing(true);
      broadcastState();
    } catch {
      /* user cancelled the picker */
    }
  };

  const leave = () => {
    history.replaceState(null, '', location.pathname);
    onLeave();
  };

  const copyLink = () => navigator.clipboard?.writeText(location.href);

  const peerList = Object.entries(peers);
  const myStream = sharing ? screenRef.current : localStream;

  return (
    <div className={`room ${chatOpen ? 'with-chat' : ''}`}>
      <header>
        <strong>Room: {roomId}</strong>
        <span>{peerList.length + 1} in call</span>
        <button className="ghost" onClick={copyLink}>Copy invite link</button>
      </header>

      {error && <p className="error">{error}</p>}

      <section className={`grid n${Math.min(peerList.length + 1, 4)}`}>
        <Video stream={myStream} muted label={`${name} (you)${sharing ? ' · sharing' : ''}`} off={!sharing && !videoOn} />
        {peerList.map(([id, p]) => (
          <Video key={id} stream={p.stream} label={`${p.name}${p.screen ? ' · sharing' : ''}${p.audio === false ? ' · muted' : ''}`} off={!p.screen && p.video === false} />
        ))}
      </section>

      <nav className="controls">
        <button onClick={toggleAudio} className={audioOn ? '' : 'off'} aria-pressed={!audioOn}>{audioOn ? 'Mute' : 'Unmute'}</button>
        <button onClick={toggleVideo} className={videoOn ? '' : 'off'} aria-pressed={!videoOn}>{videoOn ? 'Stop video' : 'Start video'}</button>
        <button onClick={toggleShare} className={sharing ? 'active' : ''} aria-pressed={sharing}>{sharing ? 'Stop sharing' : 'Share screen'}</button>
        <button onClick={() => setChatOpen((o) => !o)} aria-pressed={chatOpen}>Chat</button>
        <button onClick={leave} className="danger">Leave</button>
      </nav>

      {chatOpen && <Chat messages={messages} selfId={socketRef.current?.id} onSend={(t) => socketRef.current?.emit('chat-message', t)} />}
    </div>
  );
}
