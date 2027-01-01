import type { GameId } from '../../shared/constants.ts';
import { FLOOR, INK, PAINTS } from './paints.ts';

// Cover pictures for the games, drawn with the same characters you play as.

type BuddyProps = { x: number; y: number; r: number; color: string; look: [number, number]; mood: 'grin' | 'gasp' };

function Buddy({ x, y, r, color, look: [lx, ly], mood }: BuddyProps) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 100})`}>
      <circle r="100" fill={color} stroke="#fff" strokeWidth="16" />
      {[-36, 36].map((side) => (
        <g key={side} transform={`translate(${side + lx * 14} ${-18 + ly * 14})`}>
          <circle r="30" fill="#fff" />
          <circle cx={lx * 12} cy={ly * 12} r="15" fill={INK} />
        </g>
      ))}
      {mood === 'grin'
        ? <path d="M-34 34 Q0 76 34 34 Z" fill={INK} stroke={INK} strokeWidth="8" strokeLinejoin="round" />
        : <ellipse cy="50" rx="17" ry="21" fill={INK} />}
    </g>
  );
}

function PaintArt() {
  const trail = { fill: 'none', strokeWidth: 130, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <>
      <rect width="600" height="600" fill={FLOOR} />
      <path {...trail} d="M-80 90 H210 V-80" stroke={PAINTS[6]} />
      <path {...trail} d="M680 560 H470 V330" stroke={PAINTS[2]} />
      <path {...trail} d="M680 130 H430" stroke={PAINTS[1]} />
      <path {...trail} d="M-80 500 H130 V320 H250" stroke={PAINTS[0]} />
      <g fill={PAINTS[0]}>
        <circle cx="330" cy="470" r="17" /><circle cx="375" cy="425" r="10" /><circle cx="290" cy="195" r="13" />
      </g>
      <g fill={PAINTS[1]}><circle cx="330" cy="62" r="12" /><circle cx="300" cy="100" r="8" /></g>
      <Buddy x={470} y={310} r={62} color={PAINTS[2]} look={[-1, 0]} mood="gasp" />
      <Buddy x={410} y={130} r={66} color={PAINTS[1]} look={[-0.7, 0.7]} mood="gasp" />
      <Buddy x={255} y={320} r={112} color={PAINTS[0]} look={[0.9, -0.3]} mood="grin" />
    </>
  );
}

function PotatoArt() {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const at = (turn: number) => `${300 + Math.cos(turn) * 700},${250 + Math.sin(turn) * 700}`;
    const turn = (i / 12) * Math.PI * 2;
    return <polygon key={i} points={`300,250 ${at(turn)} ${at(turn + Math.PI / 12)}`} fill="#ff6a45" />;
  });
  return (
    <>
      <rect width="600" height="600" fill={PAINTS[2]} />
      {rays}
      <Buddy x={70} y={345} r={68} color={PAINTS[6]} look={[1, -0.3]} mood="gasp" />
      <Buddy x={535} y={330} r={64} color={PAINTS[5]} look={[-1, -0.3]} mood="gasp" />
      <Buddy x={300} y={420} r={118} color={PAINTS[0]} look={[0, -1]} mood="gasp" />
      <g className="art-bomb">
        <path d="M362 92 Q392 30 452 52" fill="none" stroke={INK} strokeWidth="16" strokeLinecap="round" />
        <path d="M452 2 L465 36 L500 30 L476 56 L498 84 L463 78 L448 110 L438 76 L402 78 L428 54 L410 24 L442 36 Z" fill={PAINTS[1]} stroke="#fff" strokeWidth="6" strokeLinejoin="round" />
        <circle cx="300" cy="190" r="118" fill={INK} stroke="#fff" strokeWidth="14" />
        <path d="M222 168 Q236 112 290 98" fill="none" stroke="#fff" strokeWidth="18" strokeLinecap="round" opacity="0.85" />
      </g>
    </>
  );
}

/** Three players looking up at whatever is above them. */
export function FriendsArt() {
  return (
    <svg className="friends" viewBox="0 0 320 150" aria-hidden="true">
      <Buddy x={62} y={112} r={46} color={PAINTS[1]} look={[0.5, -0.9]} mood="grin" />
      <Buddy x={262} y={118} r={42} color={PAINTS[5]} look={[-0.5, -0.9]} mood="grin" />
      <Buddy x={162} y={96} r={62} color={PAINTS[0]} look={[0, -1]} mood="grin" />
    </svg>
  );
}

/** Decorative: whatever shows it also gives the game's name. */
export function GameArt({ game }: { game: GameId }) {
  return (
    <svg className="art" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {game === 'paint' ? <PaintArt /> : <PotatoArt />}
    </svg>
  );
}
