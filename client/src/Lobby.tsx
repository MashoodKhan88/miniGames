import { useEffect, useState, type FormEvent } from 'react';
import { NAME_MAX, ROOM_CODE_LENGTH } from '../../shared/constants.ts';
import type { Phase } from '../../shared/protocol.ts';
import { goFullScreen, leaveFullScreen } from './fullScreen.ts';
import { codeInUrl, createRoom, joinRoom, type NetState } from './net.ts';
import { TitleFloor } from './TitleFloor.tsx';

const NAME_KEY = 'paint-arena:name';
const PHASES: Record<Phase, string> = {
  warmup: 'Warming up', countdown: 'Starting', round: 'Round on', results: 'Between rounds',
};

type Problem = { where: 'name' | 'code' | 'rooms'; text: string };

export function Lobby({ net }: { net: NetState }) {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [invite] = useState(() => codeInUrl()?.toUpperCase().slice(0, ROOM_CODE_LENGTH) ?? '');
  const [code, setCode] = useState(invite);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(leaveFullScreen, []);

  async function go(where: Problem['where'], action: (name: string) => Promise<string | null>) {
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem({ where: 'name', text: 'Enter a name first, so others know who you are.' });
      document.getElementById('name')?.focus();
      return;
    }
    localStorage.setItem(NAME_KEY, trimmed);
    setBusy(true);
    setProblem(null);
    // Has to happen during the tap itself, so it can't wait for the reply
    if (matchMedia('(pointer: coarse)').matches) void goFullScreen();
    const error = await action(trimmed);
    // On success this screen is already gone
    if (error) {
      leaveFullScreen();
      setProblem({ where: /name/i.test(error) ? 'name' : where, text: error });
      setBusy(false);
    }
  }

  const create = () => go('rooms', createRoom);
  const join = (target: string, where: Problem['where']) => go(where, (n) => joinRoom(target, n));
  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim().length === ROOM_CODE_LENGTH) void join(code, 'code');
    else setProblem({ where: 'code', text: 'Room codes have 4 letters.' });
  };
  const submitName = (e: FormEvent) => {
    e.preventDefault();
    void (invite ? join(invite, 'code') : create());
  };

  const note = (where: Problem['where']) =>
    problem?.where === where && <p className="problem" role="alert">{problem.text}</p>;
  // Not disabled while connecting: requests wait and are sent once connected
  const disabled = busy;

  return (
    <main className="lobby">
      <TitleFloor />
      <p className="pitch">Cover more floor than your friends in 60 seconds. Painting over their colour takes it from them.</p>
      {net.notice && <p className="notice" role="status">{net.notice}</p>}
      {!net.online && <p className="notice" role="status">Connecting to the server…</p>}

      <div className="entry">
        <form onSubmit={submitName}>
          <label htmlFor="name">Your name</label>
          <div className="field-row">
            <input id="name" value={name} maxLength={NAME_MAX} autoComplete="nickname" autoFocus
              onChange={(e) => setName(e.target.value)} />
            <button className="primary" disabled={disabled}>{invite ? `Join room ${invite}` : 'Create a room'}</button>
          </div>
          {note('name')}
        </form>

        <form onSubmit={submitCode}>
          <label htmlFor="code">Have a room code?</label>
          <div className="field-row">
            <input id="code" className="code-input" value={code} maxLength={ROOM_CODE_LENGTH} autoComplete="off"
              spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button disabled={disabled}>Join</button>
          </div>
          {note('code')}
        </form>
      </div>

      <section className="rooms" aria-labelledby="rooms-heading">
        <div className="rooms-head">
          <h2 id="rooms-heading">Open rooms</h2>
          {invite && <button onClick={create} disabled={disabled}>Create a room</button>}
        </div>
        {note('rooms')}
        {net.lobby.length === 0 ? (
          <p className="empty">Nobody is playing yet. Create a room and send a friend the link.</p>
        ) : (
          <ul>
            {net.lobby.map((room) => (
              <li key={room.code}>
                <span className="room-code">{room.code}</span>
                <span className="room-host">{room.host}’s room</span>
                <span className="room-count">{room.players} of {room.max}</span>
                <span className="room-phase">{PHASES[room.phase]}</span>
                <button disabled={disabled || room.players >= room.max} onClick={() => join(room.code, 'rooms')}
                  aria-label={`Join ${room.host}’s room`}>
                  {room.players >= room.max ? 'Full' : 'Join'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
