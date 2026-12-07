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
    <aside className="chat">
      <h2>Chat</h2>
      <ul aria-live="polite">
        {messages.map((m, i) => (
          <li key={i} className={m.from === selfId ? 'mine' : ''}>
            <span className="meta">
              {m.from === selfId ? 'You' : m.name} · {new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
            <p>{m.text}</p>
          </li>
        ))}
        <li ref={endRef} />
      </ul>
      <form onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" maxLength={1000} aria-label="Message" />
        <button type="submit">Send</button>
      </form>
    </aside>
  );
}
