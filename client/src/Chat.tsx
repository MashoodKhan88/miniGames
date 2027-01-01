import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { CHAT_MAX } from '../../shared/constants.ts';
import type { ChatMessage } from '../../shared/protocol.ts';
import { sendChat } from './net.ts';
import { PAINTS } from './paints.ts';

type Props = { messages: ChatMessage[]; autoFocus?: boolean; onSent?: () => void };

export function Chat({ messages, autoFocus = false, onSent }: Props) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const atBottom = useRef(true);

  // Follow new messages, unless someone has scrolled up to read
  useLayoutEffect(() => {
    if (atBottom.current) list.current!.scrollTop = list.current!.scrollHeight;
  }, [messages]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || (e.target as HTMLElement).closest?.('input, button, a')) return;
      e.preventDefault();
      input.current!.focus();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const message = text.trim();
    input.current!.blur();
    setProblem(null);
    if (!message) return;
    setText('');
    const error = await sendChat(message);
    if (!error) return onSent?.();
    setProblem(error);
    setText((current) => current || message);
  }

  return (
    <section className="chat" aria-label="Chat">
      <ol ref={list} aria-live="polite" onScroll={(e) => {
        const el = e.currentTarget;
        atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
      }}>
        {messages.map((m) => (
          <li key={m.id} className={m.from ? undefined : 'system'}>
            {m.from && <><i className="swatch" style={{ background: PAINTS[m.from.color] }} /><b>{m.from.name}</b> </>}
            {m.text}
          </li>
        ))}
      </ol>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <form onSubmit={submit}>
        <input ref={input} value={text} maxLength={CHAT_MAX} placeholder={onSent ? 'Say something' : 'Press Enter to chat'} aria-label="Message"
          enterKeyHint="send" autoFocus={autoFocus}
          autoComplete="off" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur(); }} />
      </form>
    </section>
  );
}
