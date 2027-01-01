import { useEffect, useState } from 'react';
import { MIN_PLAYERS } from '../../shared/constants.ts';
import type { RoomState, RoundResult } from '../../shared/protocol.ts';
import { GAMES } from './games.ts';
import { startGame } from './net.ts';
import { PAINTS } from './paints.ts';
import { copyText } from './share.ts';

// Pieces shared by the computer and phone versions of the room.

type StatusProps = { room: RoomState; selfId: string; secondsLeft: number; out: string[]; holder: string | null };

/** The timer during a round; otherwise what is happening and what to do about it. */
export function Status({ room, selfId, secondsLeft, out, holder }: StatusProps) {
  const [problem, setProblem] = useState<string | null>(null);

  if (room.phase === 'round' && GAMES[room.game].knockout) {
    const left = room.players.length - out.length;
    if (holder === selfId) return <p className="status danger" role="alert">You have the bomb! Touch someone</p>;
    if (out.includes(selfId)) return <p className="status">You’re out. {left} still in</p>;
    return <p className="status">{left} still in</p>;
  }
  if (room.phase === 'round') {
    return (
      <p className={secondsLeft <= 10 ? 'timer ending' : 'timer'} role="timer">
        {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
      </p>
    );
  }
  if (room.phase === 'countdown') return <p className="status">Get ready</p>;
  if (room.phase === 'results') return <p className="status">Back to warm-up in {secondsLeft}</p>;

  const here = room.players.filter((p) => p.connected).length;
  if (here < MIN_PLAYERS) return <p className="status">Warm up while you wait for someone to join</p>;
  if (room.hostId !== selfId) {
    const host = room.players.find((p) => p.id === room.hostId);
    return <p className="status">Waiting for {host?.name} to start {GAMES[room.game].name}</p>;
  }
  return (
    <div className="status">
      <button className="primary" onClick={async () => setProblem(await startGame())}>Start the game</button>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </div>
  );
}

/** What is shown over the arena: the countdown, the results, or that we are offline. */
export function Overlays({ room, secondsLeft, online }: { room: RoomState; secondsLeft: number; online: boolean }) {
  return (
    <>
      {room.phase === 'countdown' && <p className="countdown" aria-live="assertive">{secondsLeft}</p>}
      {room.phase === 'results' && room.results && <Results results={room.results} ranked={GAMES[room.game].knockout} />}
      {!online && <p className="reconnecting" role="status">Reconnecting…</p>}
    </>
  );
}

/** `ranked` shows finishing places; otherwise, how much of the floor each player covered. */
function Results({ results, ranked }: { results: RoundResult[]; ranked: boolean }) {
  const winners = results.filter((r) => r.won).map((r) => r.name);
  const names = new Intl.ListFormat('en').format(winners);
  return (
    <section className="results" aria-live="polite">
      <h2>{winners.length > 1 ? `${names} tie` : `${names} wins`}</h2>
      <ol>
        {results.map((r) => (
          <li key={r.id}>
            <i className="swatch" style={{ background: PAINTS[r.color] }} />
            <span className="who-name">{r.name}</span>
            <span className="bar" hidden={ranked}><i style={{ width: `${r.share * 100}%`, background: PAINTS[r.color] }} /></span>
            <span className="share">{ranked ? ordinal(1 + results.filter((other) => other.share > r.share).length) : `${(r.share * 100).toFixed(1)}%`}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const ordinal = (n: number): string => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

export function CopyLink({ link }: { link: string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (result !== 'copied') return;
    const timer = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(timer);
  }, [result]);

  if (result === 'failed') {
    return <input className="link" readOnly autoFocus value={link} aria-label="Link to this room" onFocus={(e) => e.target.select()} />;
  }
  return (
    <button onClick={async (e) => {
      // Give the keyboard back to the game, or Space would press this again
      e.currentTarget.blur();
      setResult((await copyText(link)) ? 'copied' : 'failed');
    }}>
      {result === 'copied' ? 'Link copied' : 'Copy link'}
    </button>
  );
}

export function useSecondsLeft(endsAt: number | null): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    setNow(performance.now());
    if (endsAt === null) return;
    const timer = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(timer);
  }, [endsAt]);
  return endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
}
