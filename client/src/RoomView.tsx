import { useEffect, useState } from 'react';
import { MIN_PLAYERS } from '../../shared/constants.ts';
import type { RoomState, RoundResult } from '../../shared/protocol.ts';
import { Arena } from './Arena.tsx';
import { Chat } from './Chat.tsx';
import type { ArenaState } from './game/arenaState.ts';
import { KeyState } from './game/input.ts';
import { leaveRoom, startGame, type NetState } from './net.ts';
import { PAINTS } from './paints.ts';
import { Scoreboard } from './Scoreboard.tsx';
import { copyText, shareLink } from './share.ts';
import { TouchControls } from './TouchControls.tsx';
import { useTouch } from './useTouch.ts';

type Props = { net: NetState; room: RoomState; arena: ArenaState; selfId: string };

export function RoomView({ net, room, arena, selfId }: Props) {
  const secondsLeft = useSecondsLeft(net.phaseEndsAt);
  const [keys] = useState(() => new KeyState());
  const touch = useTouch();

  // On a phone you may have scrolled down the lobby to get here
  useEffect(() => scrollTo(0, 0), []);

  return (
    <main className={touch ? 'room touch' : 'room'}>
      <header>
        <div className="room-id">
          <span className="room-code">{room.code}</span>
          <CopyLink link={shareLink(location, net.lanOrigin, room.code)} />
        </div>
        <Status room={room} selfId={selfId} secondsLeft={secondsLeft} />
        <button className="quiet" onClick={leaveRoom}>Leave room</button>
      </header>

      <div className="stage">
        <Arena arena={arena} keys={keys} players={room.players} online={net.online} />
        {room.phase === 'countdown' && <p className="countdown" aria-live="assertive">{secondsLeft}</p>}
        {room.phase === 'results' && room.results && <Results results={room.results} />}
        {!net.online && <p className="reconnecting" role="status">Reconnecting…</p>}
      </div>

      <aside>
        <Scoreboard room={room} scores={net.scores} selfId={selfId} />
        <Chat messages={net.chat} touch={touch} />
      </aside>

      {touch && <TouchControls keys={keys} />}
      <p className="controls">
        {touch
          ? <>Drag on the pad to move. </>
          : <>Move with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or the arrow keys. Dash with <kbd>Space</kbd>. </>}
        Run over a splat to burst it in your colour.
        {touch && <span className="turn"> Turn your phone sideways for a bigger arena.</span>}
      </p>
    </main>
  );
}

function Status({ room, selfId, secondsLeft }: { room: RoomState; selfId: string; secondsLeft: number }) {
  const [problem, setProblem] = useState<string | null>(null);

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
    return <p className="status">Waiting for {host?.name} to start the game</p>;
  }
  return (
    <div className="status">
      <button className="primary" onClick={async () => setProblem(await startGame())}>Start the game</button>
      {problem && <p className="problem" role="alert">{problem}</p>}
    </div>
  );
}

function Results({ results }: { results: RoundResult[] }) {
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
            <span className="bar"><i style={{ width: `${r.share * 100}%`, background: PAINTS[r.color] }} /></span>
            <span className="share">{(r.share * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function CopyLink({ link }: { link: string }) {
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

function useSecondsLeft(endsAt: number | null): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    setNow(performance.now());
    if (endsAt === null) return;
    const timer = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(timer);
  }, [endsAt]);
  return endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
}
