import { useEffect, useRef, useState } from 'react';

export default function Chat({ messages, selfId, onSend }) {
  const [text, setText] = useState('');
  const endRef = useRef();
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSend(text);
    setText('');
  };

  return (
    <div className="chat">
      <ul aria-live="polite">
        {messages.length === 0 && <li className="empty">No messages yet. Say hello to the room.</li>}
        {messages.map((m, i) => (
          <li key={i} className={m.from === selfId ? 'mine' : ''}>
            <span className="meta">
              {m.from === selfId ? 'You' : m.name}, {new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
            <p>{m.text}</p>
          </li>
        ))}
        <li ref={endRef} />
      </ul>
      <form onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message the room" maxLength={1000} aria-label="Message" />
        <button type="submit" className="send">Send</button>
      </form>
    </div>
  );
}
