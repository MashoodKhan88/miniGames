import type { ReactNode } from 'react';
import { INK, PAINTS } from './paints.ts';

// The characters on the cover pictures, and the shading they share.

/** A darker version of a colour, for outlines */
export const darker = (color: string, amount = 45): string => `color-mix(in srgb, ${color}, ${INK} ${amount}%)`;
/** A lighter one */
export const lighter = (color: string, amount = 35): string => `color-mix(in srgb, ${color}, #fff ${amount}%)`;

/** Light from the top left. Every picture has its own copy, all the same, so it doesn't matter which is used. */
export function Shading() {
  return (
    <defs>
      <radialGradient id="ball" cx="0.36" cy="0.28" r="0.78">
        <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
        <stop offset="0.35" stopColor="#fff" stopOpacity="0.08" />
        <stop offset="0.6" stopColor={INK} stopOpacity="0" />
        <stop offset="1" stopColor={INK} stopOpacity="0.42" />
      </radialGradient>
      <linearGradient id="below" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor={INK} stopOpacity="0.3" />
      </linearGradient>
      <radialGradient id="glow">
        <stop offset="0" stopColor="#fffbd0" />
        <stop offset="0.45" stopColor="#ffe066" stopOpacity="0.9" />
        <stop offset="1" stopColor="#ffb02e" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

export type Mood = 'grin' | 'gasp' | 'worried' | 'fierce' | 'laugh';
type FaceProps = { look?: [number, number]; mood: Mood };

/** Eyes and a mouth, for a head 200 wide with its middle at 0, 0 */
export function Face({ look: [lx, ly] = [0, 0], mood }: FaceProps) {
  return (
    <g transform={`translate(${lx * 10} ${ly * 8})`}>
      {mood === 'laugh' ? (
        <g fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round">
          <path d="M-54 -14 Q-36 -40 -18 -14" /><path d="M18 -14 Q36 -40 54 -14" />
        </g>
      ) : [-33, 33].map((side) => (
        <g key={side} transform={`translate(${side} -20)`}>
          <ellipse rx="27" ry="31" fill="#fff" stroke={INK} strokeOpacity="0.55" strokeWidth="4" />
          <circle cx={lx * 11} cy={ly * 13} r="16" fill={INK} />
          <circle cx={lx * 11 - 5} cy={ly * 13 - 6} r="5.5" fill="#fff" />
        </g>
      ))}
      {mood === 'fierce' && <path d="M-66 -62 L-14 -38 M66 -62 L14 -38" stroke={INK} strokeWidth="12" strokeLinecap="round" />}
      <Mouth mood={mood} />
    </g>
  );
}

function Mouth({ mood }: { mood: Mood }) {
  const line = { stroke: INK, strokeWidth: 5, strokeLinejoin: 'round' } as const;
  if (mood === 'gasp') {
    return <><ellipse cy="47" rx="18" ry="23" fill="#7d1230" {...line} /><ellipse cy="58" rx="11" ry="9" fill="#ff7d8c" /></>;
  }
  if (mood === 'worried') {
    return <><path d="M-26 58 Q-22 26 2 28 Q28 30 26 52 Q2 42 -26 58 Z" fill="#7d1230" {...line} /><path d="M-10 46 Q2 38 15 45 Q2 41 -10 46 Z" fill="#ff7d8c" stroke="#ff7d8c" strokeWidth="5" /></>;
  }
  return <><path d="M-35 28 Q0 38 35 28 Q31 68 0 69 Q-31 68 -35 28 Z" fill="#7d1230" {...line} /><path d="M-17 58 Q0 42 17 58 Q0 71 -17 58 Z" fill="#ff7d8c" /></>;
}

type BuddyProps = FaceProps & { x: number; y: number; r: number; color: string; turn?: number };

export function Buddy({ x, y, r, color, turn = 0, ...face }: BuddyProps) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${r / 100})`}>
      <Ball color={color} />
      <Face {...face} />
    </g>
  );
}

/** A shiny ball 200 wide */
export function Ball({ color }: { color: string }) {
  return (
    <>
      <circle r="97" fill={color} style={{ stroke: darker(color) }} strokeWidth="7" />
      <circle r="94" fill="url(#ball)" />
      <ellipse cx="-44" cy="-64" rx="20" ry="10" transform="rotate(-38 -44 -64)" fill="#fff" opacity="0.75" />
    </>
  );
}

/** Three friends, cheering */
export function Friends() {
  const bits: [number, number, number, string][] = [
    [34, 46, 20, PAINTS[6]], [72, 20, -30, PAINTS[1]], [20, 92, 60, PAINTS[2]], [110, 44, 40, '#fff'],
    [286, 30, 25, PAINTS[1]], [330, 56, -20, PAINTS[5]], [306, 74, 70, PAINTS[6]], [250, 10, 50, PAINTS[3]],
  ];
  return (
    <svg className="friends" viewBox="0 0 360 160" aria-hidden="true">
      <Shading />
      {bits.map(([x, y, turn, color]) => <rect key={`${x}`} x={x} y={y} width="8" height="6" fill={color} transform={`rotate(${turn} ${x} ${y})`} />)}
      <Squiggle x={18} y={66} turn={-20} color={PAINTS[6]} />
      <Squiggle x={268} y={42} turn={30} color={PAINTS[1]} />
      <Buddy x={84} y={118} r={50} color={PAINTS[1]} mood="laugh" turn={-6} />
      <Buddy x={276} y={118} r={50} color={PAINTS[5]} mood="laugh" turn={6} />
      <Buddy x={180} y={102} r={70} color={PAINTS[0]} mood="grin" />
    </svg>
  );
}

/** A curl of paper */
export function Squiggle({ x, y, turn, color }: { x: number; y: number; turn: number; color: string }): ReactNode {
  return <path transform={`translate(${x} ${y}) rotate(${turn})`} d="M0 0 Q7 -9 12 0 T24 0" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" />;
}
