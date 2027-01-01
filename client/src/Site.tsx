import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { GAME_IDS, NAME_MAX, ROOM_CODE_LENGTH } from '../../shared/constants.ts';
import type { Phase } from '../../shared/protocol.ts';
import { Buddy, Shading } from './Buddy.tsx';
import { goFullScreen, leaveFullScreen } from './fullScreen.ts';
import { GameArt } from './GameArt.tsx';
import { GAMES } from './games.ts';
import { Close, People, Plus } from './icons.tsx';
import { Logo } from './Logo.tsx';
import type { NetState } from './net.ts';
import { PAINTS } from './paints.ts';
import { gamePage, goTo, HOME, roomPage } from './route.ts';

// What every page outside a room shares.

const SITE = 'Mashood’s Arena';
const NAME_KEY = 'paint-arena:name';

export const PHASES: Record<Phase, string> = {
  warmup: 'Warming up', countdown: 'Starting', round: 'Round on', results: 'Between rounds',
};

/** A link to another page that doesn't reload the site. */
export function Link({ to, className, label, children }: { to: string; className?: string; label?: string; children: ReactNode }) {
  const onClick = (e: MouseEvent) => {
    // Leave "open in a new tab" and the like to the browser
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    goTo(to);
  };
  return <a href={to || '/'} className={className} aria-label={label} onClick={onClick}>{children}</a>;
}

/** The bar at the top, any news, and the page itself. */
export function Site({ net, title, children }: { net: NetState; title: string | null; children: ReactNode }) {
  useEffect(() => { document.title = title ? `${title} | ${SITE}` : SITE; }, [title]);
  return (
    <div className="site">
      <Backdrop />
      <header className="bar">
        <Link to={HOME} className="logo" label={SITE}><Logo /></Link>
        <CodeForm />
        <CreateRoom />
        <Online net={net} />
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
    <form className="glass" onSubmit={submit}>
      <label htmlFor="code">Room code</label>
      <input id="code" value={code} maxLength={ROOM_CODE_LENGTH} placeholder="ABCD"
        autoComplete="off" autoCapitalize="characters" spellCheck={false}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
      <button className="gold">Join</button>
    </form>
  );
}

/** Rooms belong to a game, so this asks which one first. */
function CreateRoom() {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  return (
    <>
      <button className="glass create" onClick={() => dialog.current?.showModal()}><Plus />Create room</button>
      {/* A click on the dialog itself, rather than anything in it, is on the dark part around it */}
      <dialog ref={dialog} className="picker" aria-labelledby="picker" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <div>
          <h2 id="picker">Which game?</h2>
          <button className="quiet" aria-label="Close" onClick={close}><Close /></button>
          <ul onClick={close}>
            {GAME_IDS.map((id) => (
              <li key={id}><Link to={gamePage(id)}><GameArt game={id} />{GAMES[id].name}</Link></li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}

/** How many people have the site open, and whether we are connected */
function Online({ net }: { net: NetState }) {
  return (
    <div className="online">
      {net.peopleOnline !== null && <span className="glass"><People />Online: {net.peopleOnline.toLocaleString('en')}</span>}
      <span className={net.online ? 'me on' : 'me'} role="img" aria-label={net.online ? 'Connected' : 'Not connected'}>
        <svg viewBox="0 0 100 100"><Shading /><Buddy x={50} y={54} r={40} color={PAINTS[0]} mood="grin" /></svg>
      </span>
    </div>
  );
}

/** Soft shapes and sparkles behind everything */
function Backdrop() {
  const sparkles: [number, number, number][] = [
    [9, 20, 14], [10, 35, 20], [7, 58, 24], [7, 89, 14], [70, 11, 18], [92, 19, 20], [94, 41, 28], [91, 83, 46], [92.5, 80, 16], [84, 95, 14],
  ];
  return (
    <div className="backdrop" aria-hidden="true">
      {sparkles.map(([x, y, size]) => (
        <svg key={`${x} ${y}`} viewBox="-10 -10 20 20" style={{ left: `${x}%`, top: `${y}%`, width: size }}>
          <path d="M0 -10 Q1.6 -1.6 10 0 Q1.6 1.6 0 10 Q-1.6 1.6 -10 0 Q-1.6 -1.6 0 -10 Z" />
        </svg>
      ))}
    </div>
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
