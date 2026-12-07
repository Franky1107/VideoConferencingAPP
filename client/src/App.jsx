import { useState } from 'react';
import Room from './Room.jsx';

const randomRoom = () => Math.random().toString(36).slice(2, 8);

export default function App() {
  const [name, setName] = useState(() => localStorage.getItem('name') || '');
  const [roomId, setRoomId] = useState(() => new URLSearchParams(location.search).get('room') || '');
  const [joined, setJoined] = useState(false);

  const join = (e) => {
    e.preventDefault();
    const id = roomId.trim() || randomRoom();
    setRoomId(id);
    try { localStorage.setItem('name', name); } catch {}
    history.replaceState(null, '', `?room=${encodeURIComponent(id)}`);
    setJoined(true);
  };

  if (joined) return <Room roomId={roomId} name={name.trim() || 'Guest'} onLeave={() => setJoined(false)} />;

  return (
    <main className="home">
      <h1>MeetUp</h1>
      <p className="tagline">Real-time video calls with chat and screen sharing.</p>
      <form onSubmit={join} className="card">
        <label>
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Doe" maxLength={32} />
        </label>
        <label>
          Room ID
          <input value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="Leave empty for a new room" maxLength={64} />
        </label>
        <button type="submit">{roomId.trim() ? 'Join room' : 'Create room'}</button>
      </form>
    </main>
  );
}
