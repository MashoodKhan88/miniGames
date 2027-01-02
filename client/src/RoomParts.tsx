import { useEffect, useRef, useState } from 'react';
import { MIN_PLAYERS, SOLO_GAMES } from '../../shared/constants.ts';
import { ENOUGH_GOALS } from '../../shared/football.ts';
import type { FootballState, RoomState, RoundResult } from '../../shared/protocol.ts';
import { GAMES } from './games.ts';
import { type Death, type NetState, type RaceNews, startGame } from './net.ts';
import { PAINTS, TEAMS } from './paints.ts';
import { ordinal, RaceCalls, RaceResults, RaceStatus } from './RaceParts.tsx';
import { copyText } from './share.ts';

// Pieces shared by the computer and phone versions of the room.

type StatusProps = { room: RoomState; selfId: string; secondsLeft: number; out: string[]; holder: string | null; goals: FootballState['goals'] | null; race: RaceNews | null };

/** The timer during a round; otherwise what is happening and what to do about it. */
export function Status({ room, selfId, secondsLeft, out, holder, goals, race }: StatusProps) {
  const [problem, setProblem] = useState<string | null>(null);

  if (room.phase === 'round' && GAMES[room.game].knockout) {
    const left = room.players.length - out.length;
    if (holder === selfId) return <p className="status danger" role="alert">You have the bomb! Touch someone</p>;
    if (out.includes(selfId)) return <p className="status">You’re out. {left} still in</p>;
    // Games without a time limit end when there is one player left
    if (room.msLeft === null) return <p className="status">{left} still in</p>;
  }
  if (room.phase === 'round' && race) return <RaceStatus race={race} selfId={selfId} />;
  if (room.phase === 'round' && goals) return <Match goals={goals} secondsLeft={room.msLeft === null ? null : secondsLeft} />;
  if (room.phase === 'round') {
    return (
      <p className={secondsLeft <= 10 ? 'timer ending' : 'timer'} role="timer">
        {clock(secondsLeft)}
      </p>
    );
  }
  if (room.phase === 'countdown') return <p className="status">Get ready</p>;
  if (room.phase === 'results') return <p className="status">Back to warm-up in {secondsLeft}</p>;

  const here = room.players.filter((p) => p.connected).length;
  if (here < MIN_PLAYERS && !SOLO_GAMES.includes(room.game)) return <p className="status">Warm up while you wait for someone to join</p>;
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

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Mini football: the score, with the time left in the middle, or null in extra time */
function Match({ goals, secondsLeft }: { goals: FootballState['goals']; secondsLeft: number | null }) {
  const score = (team: 0 | 1) => <b className={`team-${team}`} aria-label={`${TEAMS[team].name}: ${goals[team]}`}>{goals[team]}</b>;
  return (
    <div className="match">
      {score(0)}
      {secondsLeft === null
        ? <p className="next-goal" role="alert">Next goal wins</p>
        : <p className={secondsLeft <= 10 ? 'timer ending' : 'timer'} role="timer">{clock(secondsLeft)}</p>}
      {score(1)}
    </div>
  );
}

type OverlayProps = { room: RoomState; selfId: string; secondsLeft: number; net: NetState };

/** What is shown over the arena: the countdown, who died, the results, or that we are offline. */
export function Overlays({ room, selfId, secondsLeft, net }: OverlayProps) {
  const { online, deaths, teams, goals, goal } = net;
  const justStarted = useJustStarted(room.phase);
  const mine = deaths.find((d) => d.id === selfId);
  return (
    <>
      {/* The key makes each number a new element, so that each one pops in */}
      {room.phase === 'countdown' && <p className="countdown" aria-live="assertive"><span key={secondsLeft}>{secondsLeft}</span></p>}
      {room.phase === 'countdown' && teams?.[selfId] !== undefined && <YourTeam team={teams[selfId]!} />}
      {goal && (room.phase === 'round' || room.phase === 'warmup') && <Scored key={goal.key} goal={goal} room={room} />}
      {justStarted && <p className="countdown go"><span>Go!</span></p>}
      {room.phase === 'round' && mine && <YouDied key={mine.key} place={mine.place} how={GAMES[room.game].death?.you} />}
      {room.phase === 'round' && <Fallen room={room} deaths={deaths.filter((d) => d !== mine)} />}
      {net.race && <RaceCalls room={room} net={net} selfId={selfId} />}
      {room.phase === 'results' && net.race && <RaceResults room={room} race={net.race} selfId={selfId} />}
      {room.phase === 'results' && room.results && !net.race && (
        <Results results={room.results} ranked={GAMES[room.game].knockout} match={goals && teams && { goals, teams }} />
      )}
      {!online && <p className="reconnecting" role="status">Reconnecting…</p>}
    </>
  );
}

/** Mini football: shown before a match, so that nobody runs the wrong way */
function YourTeam({ team }: { team: 0 | 1 }) {
  return (
    <p className={`your-team team-${team}`}>
      You’re on the {TEAMS[team].name.toLowerCase()} team. Score on the {team === 0 ? 'right' : 'left'}
    </p>
  );
}

function Scored({ goal: { team, by, own }, room }: { goal: NonNullable<NetState['goal']>; room: RoomState }) {
  useEffect(() => { navigator.vibrate?.(120); }, []);
  const name = room.players.find((p) => p.id === by)?.name;
  return (
    <div className="goal" role="alert">
      <strong className={`team-${team}`}>Goal!</strong>
      <p>{name ? (own ? `${name} put it in their own goal` : `${name} scores for ${TEAMS[team].name}`) : `${TEAMS[team].name} score`}</p>
    </div>
  );
}

function YouDied({ place, how }: { place: number | null; how: string | undefined }) {
  // Phones buzz, where the browser allows it
  useEffect(() => { navigator.vibrate?.(150); }, []);
  return (
    <div className="death" role="alert">
      <strong>You died!</strong>
      <p>{how}</p>
      <p className="place">{place === null ? 'Nobody is left, so it’s a tie' : `You finished ${ordinal(place)}`}</p>
    </div>
  );
}

/** A line for everyone else who has just gone out */
function Fallen({ room, deaths }: { room: RoomState; deaths: Death[] }) {
  return (
    <ul className="fallen" aria-live="polite">
      {deaths.slice(-3).map(({ key, id }) => {
        const player = room.players.find((p) => p.id === id);
        return player && (
          <li key={key}>
            <i className="swatch" style={{ background: PAINTS[player.color] }} />
            <span><b>{player.name}</b> {GAMES[room.game].death?.them}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** True for a moment when the countdown ends, but not when joining halfway through a round */
function useJustStarted(phase: RoomState['phase']): boolean {
  const [started, setStarted] = useState(false);
  const before = useRef(phase);
  useEffect(() => {
    const begins = before.current === 'countdown' && phase === 'round';
    before.current = phase;
    setStarted(begins);
    if (!begins) return;
    const timer = setTimeout(() => setStarted(false), 800);
    return () => clearTimeout(timer);
  }, [phase]);
  return started;
}

/** The ids of whoever just won, while the results are up */
export const winnersOf = (room: RoomState): string[] =>
  room.phase === 'results' ? (room.results ?? []).filter((r) => r.won).map((r) => r.id) : [];

type Side = { goals: FootballState['goals']; teams: NonNullable<NetState['teams']> };

/** Mini football: who won, and who scored */
function MatchResults({ results, goals, teams }: { results: RoundResult[] } & Side) {
  const winner = results.find((r) => r.won);
  const team = winner && teams[winner.id];
  return (
    <section className="results" aria-live="polite">
      <h2>{team === undefined ? 'It’s a draw' : `${TEAMS[team].name} win`}</h2>
      <div className="sides">
        {([0, 1] as const).map((side) => (
          <div key={side}>
            <b className={`team-${side}`} aria-label={`${TEAMS[side].name}: ${goals[side]}`}>{goals[side]}</b>
            <ul>
              {results.filter((r) => teams[r.id] === side).map((r) => (
                <li key={r.id}><span className="who-name">{r.name}</span><Balls count={Math.round(r.share * ENOUGH_GOALS)} /></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

const Balls = ({ count }: { count: number }) =>
  count === 0 ? null : <span className="balls" role="img" aria-label={`${count} ${count === 1 ? 'goal' : 'goals'}`}>{Array.from({ length: count }, (_, i) => <i key={i} />)}</span>;

type ResultsProps = { results: RoundResult[]; ranked: boolean; match: Side | null };

/** `ranked` shows finishing places; otherwise, how much of the floor each player covered. */
function Results({ results, ranked, match }: ResultsProps) {
  if (match) return <MatchResults results={results} {...match} />;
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
  const left = () => (endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)));
  // Only the whole seconds are kept, so the page isn't redrawn in between
  const [seconds, setSeconds] = useState(left);
  useEffect(() => {
    setSeconds(left());
    if (endsAt === null) return;
    const timer = setInterval(() => setSeconds(left()), 100);
    return () => clearInterval(timer);
  }, [endsAt]);
  return seconds;
}
