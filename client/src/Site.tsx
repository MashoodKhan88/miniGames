import { useEffect, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { NAME_MAX, ROOM_CODE_LENGTH } from '../../shared/constants.ts';
import type { Phase } from '../../shared/protocol.ts';
import { goFullScreen, leaveFullScreen } from './fullScreen.ts';
import type { NetState } from './net.ts';
import { goTo, HOME, roomPage } from './route.ts';

// What every page outside a room shares.

const SITE = 'Mashood’s Arena';
const NAME_KEY = 'paint-arena:name';

export const PHASES: Record<Phase, string> = {
  warmup: 'Warming up', countdown: 'Starting', round: 'Round on', results: 'Between rounds',
};

/** A link to another page that doesn't reload the site. */
export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const onClick = (e: MouseEvent) => {
    // Leave "open in a new tab" and the like to the browser
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    goTo(to);
  };
  return <a href={to || '/'} className={className} onClick={onClick}>{children}</a>;
}

/** The bar at the top, any news, and the page itself. */
export function Site({ net, title, children }: { net: NetState; title: string | null; children: ReactNode }) {
  useEffect(() => { document.title = title ? `${title} | ${SITE}` : SITE; }, [title]);
  return (
    <div className="site">
      <header className="bar">
        <Link to={HOME} className="logo">{SITE}</Link>
        <CodeForm />
      </header>
      {net.notice && <p className="notice" role="status">{net.notice}</p>}
      {!net.online && <p className="notice" role="status">Connecting to the server…</p>}
      {children}
    </div>
  );
}

function CodeForm() {
  const [code, setCode] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== ROOM_CODE_LENGTH) return document.getElementById('code')?.focus();
    goTo(roomPage(code));
    setCode('');
  };
  return (
    <form onSubmit={submit}>
      <input id="code" value={code} maxLength={ROOM_CODE_LENGTH} placeholder="Room code" aria-label="Room code, 4 letters"
        autoComplete="off" autoCapitalize="characters" spellCheck={false}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
      <button>Join</button>
    </form>
  );
}

type NameFormProps = { button: string; action: (name: string) => Promise<string | null> };

/** Asks who you are, then creates or joins a room. */
export function NameForm({ button, action }: NameFormProps) {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem('Enter a name first, so others know who you are.');
      document.getElementById('name')?.focus();
      return;
    }
    localStorage.setItem(NAME_KEY, trimmed);
    setBusy(true);
    setProblem(null);
    // Has to happen during the tap itself, so it can't wait for the reply
    if (matchMedia('(pointer: coarse)').matches) void goFullScreen();
    const error = await action(trimmed);
    // On success this page is already gone
    if (!error) return;
    leaveFullScreen();
    setProblem(error);
    setBusy(false);
  }

  return (
    <form className="name-form" onSubmit={submit}>
      <label htmlFor="name">Your name</label>
      <div>
        <input id="name" value={name} maxLength={NAME_MAX} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
        {/* Works while still connecting: the request waits and is sent once connected */}
        <button className="primary" disabled={busy}>{button}</button>
      </div>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </form>
  );
}
