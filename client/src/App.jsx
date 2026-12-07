import { useEffect, useRef, useState } from 'react';
import Room from './Room.jsx';
import { getLocalStream } from './media.js';

const randomRoom = () => Math.random().toString(36).slice(2, 8);

export default function App() {
  const [name, setName] = useState(() => { try { return localStorage.getItem('name') || ''; } catch { return ''; } });
  const [roomId, setRoomId] = useState(() => new URLSearchParams(location.search).get('room') || '');
  const [joinedStream, setJoinedStream] = useState(null);

  if (joinedStream) {
    return <Room roomId={roomId} name={name.trim() || 'Guest'} stream={joinedStream} onLeave={() => setJoinedStream(null)} />;
  }

  const join = (stream) => {
    const id = roomId.trim() || randomRoom();
    setRoomId(id);
    try { localStorage.setItem('name', name); } catch {}
    history.replaceState(null, '', `?room=${encodeURIComponent(id)}`);
    setJoinedStream(stream);
  };

  return <PreJoin name={name} setName={setName} roomId={roomId} setRoomId={setRoomId} onJoin={join} />;
}

function PreJoin({ name, setName, roomId, setRoomId, onJoin }) {
  const videoRef = useRef();
  const streamRef = useRef(null);
  const handedOff = useRef(false);
  const [stream, setStream] = useState(null);
  const [devices, setDevices] = useState({ cams: [], mics: [] });
  const [camId, setCamId] = useState('');
  const [micId, setMicId] = useState('');
  const [audioOn, setAudioOn] = useState(true);
  const [videoOn, setVideoOn] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getLocalStream(camId, micId).then(async (s) => {
      if (cancelled) return s.getTracks().forEach((t) => t.stop());
      streamRef.current?.getTracks().forEach((t) => t.stop());
      s.getAudioTracks().forEach((t) => (t.enabled = audioOn));
      s.getVideoTracks().forEach((t) => (t.enabled = videoOn));
      streamRef.current = s;
      setStream(s);
      // Device labels are only exposed after permission is granted, so list them now.
      const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setDevices({ cams: all.filter((d) => d.kind === 'videoinput'), mics: all.filter((d) => d.kind === 'audioinput') });
    });
    return () => { cancelled = true; };
  }, [camId, micId]);

  // Stop the preview on unmount unless it was handed to the call.
  useEffect(() => () => { if (!handedOff.current) streamRef.current?.getTracks().forEach((t) => t.stop()); }, []);

  useEffect(() => { if (videoRef.current) videoRef.current.srcObject = stream; }, [stream]);

  const toggle = (kind, on, set) => {
    stream?.getTracks().filter((t) => t.kind === kind).forEach((t) => (t.enabled = !on));
    set(!on);
  };
  const hasAudio = !!stream?.getAudioTracks().length;
  const hasVideo = !!stream?.getVideoTracks().length;

  const submit = (e) => {
    e.preventDefault();
    if (!stream) return;
    handedOff.current = true;
    onJoin(stream);
  };

  return (
    <main className="home">
      <h1>MeetUp</h1>
      <p className="tagline">Real-time video calls with chat, screen sharing and recording.</p>
      <form onSubmit={submit} className="card prejoin">
        <div className="preview tile">
          <video ref={videoRef} autoPlay playsInline muted className={hasVideo && videoOn ? '' : 'hidden'} />
          {!(hasVideo && videoOn) && <div className="avatar">{(name.trim() || 'G')[0].toUpperCase()}</div>}
          <div className="preview-controls">
            <button type="button" onClick={() => toggle('audio', audioOn, setAudioOn)} disabled={!hasAudio} className={audioOn && hasAudio ? '' : 'off'} aria-pressed={!audioOn}>
              {hasAudio ? (audioOn ? 'Mic on' : 'Mic off') : 'No mic'}
            </button>
            <button type="button" onClick={() => toggle('video', videoOn, setVideoOn)} disabled={!hasVideo} className={videoOn && hasVideo ? '' : 'off'} aria-pressed={!videoOn}>
              {hasVideo ? (videoOn ? 'Camera on' : 'Camera off') : 'No camera'}
            </button>
          </div>
        </div>
        <div className="fields">
          <label>
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" maxLength={32} />
          </label>
          <label>
            Room ID
            <input value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="Leave empty for a new room" maxLength={64} />
          </label>
          {devices.cams.length > 0 && (
            <label>
              Camera
              <select value={camId} onChange={(e) => setCamId(e.target.value)}>
                <option value="">Default</option>
                {devices.cams.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
              </select>
            </label>
          )}
          {devices.mics.length > 0 && (
            <label>
              Microphone
              <select value={micId} onChange={(e) => setMicId(e.target.value)}>
                <option value="">Default</option>
                {devices.mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
              </select>
            </label>
          )}
          <button type="submit" className="primary" disabled={!stream}>{roomId.trim() ? 'Join room' : 'Create room'}</button>
        </div>
      </form>
    </main>
  );
}
