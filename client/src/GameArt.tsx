import type { ReactNode } from 'react';
import type { GameId } from '../../shared/constants.ts';
import { Ball, Buddy, darker, Face, lighter, Shading } from './Buddy.tsx';
import { INK, PAINTS } from './paints.ts';

// Cover pictures for the games, drawn with the same characters you play as.
// Each is 600 by 480. The bottom 100 is behind the game's name on the home page.

const [COBALT, MARIGOLD, TOMATO, LEAF, VIOLET, PINK, TURQUOISE] = PAINTS;
const round = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** A blob of paint with an arm in each direction given, as [angle in degrees, reach] */
function splat(x: number, y: number, r: number, arms: [number, number][]): string {
  const points = arms.flatMap(([angle, reach], i): [number, number][] => {
    const next = i + 1 < arms.length ? arms[i + 1]![0] : arms[0]![0] + 360;
    const at = (a: number, d: number): [number, number] => [x + Math.cos((a * Math.PI) / 180) * r * d, y + Math.sin((a * Math.PI) / 180) * r * d];
    return [at(angle - 7, reach), at(angle + 7, reach), at((angle + next) / 2, 0.78)];
  });
  const middle = (i: number) => {
    const [a, b] = [points[i % points.length]!, points[(i + 1) % points.length]!];
    return `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`;
  };
  return `M${middle(points.length - 1)} ${points.map(([px, py], i) => `Q${px.toFixed(1)} ${py.toFixed(1)} ${middle(i)}`).join(' ')} Z`;
}

const Drops = ({ color, at }: { color: string; at: [number, number, number][] }) => (
  <g fill={color} style={{ stroke: darker(color, 30) }} strokeWidth="3">
    {at.map(([x, y, r]) => <ellipse key={`${x} ${y}`} cx={x} cy={y} rx={r} ry={r * 0.8} />)}
  </g>
);

function PaintArt() {
  const edge = (color: string) => ({ stroke: darker(color, 35) });
  return (
    <>
      <rect width="600" height="480" fill="#f4f7fb" />
      <path d="M0 300 Q300 230 600 330 V480 H0 Z" fill="#dde5ef" />
      <g strokeWidth="5" {...round}>
        {/* Turquoise, from the corner */}
        <path d="M-10 -10 H250 V60 Q250 122 188 122 H150 Q138 122 138 134 Q138 146 124 146 Q110 146 110 134 Q110 122 98 122 H-10 Z" fill={TURQUOISE} style={edge(TURQUOISE)} />
        <path d="M6 108 H180 Q232 108 236 60" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="9" />
        {/* Marigold, off to the right */}
        <path d="M430 76 Q520 52 610 62 V146 Q560 138 536 146 Q520 152 500 142 Q460 130 430 130 Z" fill={MARIGOLD} style={edge(MARIGOLD)} />
        <path d={splat(416, 102, 74, [[8, 1.15], [48, 1.35], [92, 1.45], [135, 1.3], [178, 1.42], [222, 1.3], [268, 1.42], [315, 1.4]])} fill={MARIGOLD} style={edge(MARIGOLD)} />
        {/* Cobalt, splashing in from the left */}
        <path d="M-10 410 Q70 350 160 336 L300 330 Q210 400 250 490 H-10 Z" fill={COBALT} style={edge(COBALT)} />
        <path transform="translate(0 154) scale(1 0.55)" d={splat(240, 318, 136, [[4, 1.3], [30, 1.05], [58, 1.25], [92, 1], [128, 1.2], [158, 1.08], [184, 1.42], [207, 1.15], [226, 1.5], [250, 1.02], [290, 1.02], [314, 1.45], [336, 1.12]])} fill={COBALT} style={edge(COBALT)} />
        {/* Tomato, sliding up from below */}
        <path d="M442 490 Q420 400 424 262 Q428 212 470 212 Q518 212 520 268 Q520 372 610 372 V490 Z" fill={TOMATO} style={edge(TOMATO)} />
      </g>
      <path d="M440 300 Q438 244 462 230" fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="9" {...round} />
      <path d="M98 330 Q120 352 160 358 M312 362 Q350 356 380 338" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="8" {...round} />
      <Drops color={COBALT} at={[[92, 232, 11], [116, 196, 7], [366, 222, 11], [392, 262, 7], [350, 186, 6], [62, 270, 7]]} />
      <Drops color={MARIGOLD} at={[[316, 58, 8], [330, 176, 8], [356, 196, 5], [482, 22, 7], [500, 190, 7]]} />
      <ellipse cx="392" cy="64" rx="17" ry="8" transform="rotate(-38 392 64)" fill="#fff" opacity="0.75" />
      <g transform="translate(414 104) scale(0.66)"><Face look={[-0.4, 0.3]} mood="gasp" /></g>
      <g transform="translate(470 268) scale(0.56)"><Face look={[-0.7, 0]} mood="gasp" /></g>
      <Buddy x={236} y={250} r={88} color={COBALT} look={[0.5, -0.1]} mood="grin" />
    </>
  );
}

/** Beams spreading from a point */
function Rays({ x, y, count, color }: { x: number; y: number; count: number; color: string }) {
  const at = (turn: number) => `${(x + Math.cos(turn) * 700).toFixed(0)},${(y + Math.sin(turn) * 700).toFixed(0)}`;
  return Array.from({ length: count }, (_, i) => {
    const turn = (i / count) * Math.PI * 2;
    return <polygon key={i} points={`${x},${y} ${at(turn)} ${at(turn + Math.PI / count)}`} fill={color} />;
  });
}

/** A star with pointed arms */
const star = (x: number, y: number, r: number, arms: number, inner = 0.5): string =>
  Array.from({ length: arms * 2 }, (_, i) => {
    const turn = (i / arms) * Math.PI - Math.PI / 2;
    const reach = i % 2 === 0 ? r : r * inner;
    return `${(x + Math.cos(turn) * reach).toFixed(1)},${(y + Math.sin(turn) * reach).toFixed(1)}`;
  }).join(' ');

function PotatoArt() {
  const arm = 'M220 306 Q174 230 224 180 M380 306 Q426 230 376 180';
  const streaks = [[70, 130, 30], [120, 60, 48], [500, 150, -35], [470, 330, 30], [110, 330, -28], [44, 220, 8], [548, 226, -6]];
  return (
    <>
      <rect width="600" height="480" fill="#ee4130" />
      <Rays x={300} y={230} count={16} color="#ff6f3c" />
      <circle cx="300" cy="235" r="270" fill="url(#glow)" />
      {streaks.map(([x, y, turn]) => <path key={x} d="M-24 0 L24 -4 L24 4 Z" fill="#ffc94d" transform={`translate(${x} ${y}) rotate(${turn})`} />)}
      <Buddy x={92} y={270} r={54} color={TURQUOISE} look={[0.9, -0.2]} mood="worried" turn={-6} />
      <Buddy x={506} y={258} r={54} color={PINK} look={[-0.9, -0.2]} mood="gasp" turn={6} />
      <g transform="translate(0 -14)"><g className="art-bomb">
        <path d="M352 76 Q372 34 410 52" fill="none" stroke="#6b4a2b" strokeWidth="13" {...round} />
        <path d="M352 76 Q372 34 410 52" fill="none" stroke="#e8c48d" strokeWidth="6" strokeDasharray="7 7" />
        <polygon points={star(420, 52, 46, 9, 0.48)} fill={TOMATO} stroke="#fff" strokeWidth="5" {...round} />
        <polygon points={star(420, 52, 31, 9, 0.5)} fill={MARIGOLD} />
        <circle cx="420" cy="52" r="11" fill="#fff8d6" />
        <rect x="318" y="66" width="52" height="34" rx="8" transform="rotate(24 344 83)" fill="#39405c" stroke="#10142e" strokeWidth="6" />
        <circle cx="300" cy="152" r="86" fill="#323954" stroke="#10142e" strokeWidth="7" />
        <circle cx="300" cy="152" r="83" fill="url(#ball)" />
        <path d="M236 138 Q246 96 284 86" fill="none" stroke="#fff" strokeWidth="13" opacity="0.8" {...round} />
      </g></g>
      <path d={arm} fill="none" style={{ stroke: darker(COBALT) }} strokeWidth="40" {...round} />
      <path d={arm} fill="none" stroke={COBALT} strokeWidth="28" {...round} />
      <Buddy x={300} y={303} r={88} color={COBALT} look={[0, -0.9]} mood="gasp" />
    </>
  );
}

const CRACK = 'M30 -66 L12 -24 L-10 -8 L-64 -20 M-10 -8 L6 24 L48 46 M6 24 L-6 52';

function FloorArt() {
  // Each slab: across, down, turn, size, and whether it is cracked
  const slabs: [number, number, number, number, boolean][] = [
    [78, 60, 0, 1, false], [228, 60, 0, 1, false], [378, 60, 0, 1, false], [528, 60, 0, 1, true],
    [78, 182, 0, 1, false], [228, 188, 0, 1, true], [398, 202, 14, 0.68, true],
    [78, 306, 0, 1, true], [214, 326, -16, 0.56, true], [530, 326, 22, 0.42, true],
    [78, 430, 0, 1, false], [528, 436, 0, 1, false],
  ];
  return (
    <>
      <rect width="600" height="480" fill="#3a1f7d" />
      <ellipse cx="360" cy="300" rx="300" ry="210" fill="#5a2fa8" opacity="0.75" />
      <ellipse cx="380" cy="320" rx="180" ry="120" fill="#7240c9" opacity="0.5" />
      {slabs.map(([x, y, turn, size, cracked]) => (
        <g key={`${x} ${y}`} transform={`translate(${x} ${y}) rotate(${turn}) scale(${size} ${size * 0.84})`}>
          <rect x="-70" y="-70" width="140" height="142" rx="18" fill={cracked ? '#b8741a' : '#8f9dbd'} stroke={INK} strokeOpacity="0.5" strokeWidth="5" />
          <rect x="-70" y="-70" width="140" height="122" rx="18" fill={cracked ? '#ffc35c' : '#eef2f9'} />
          <rect x="-70" y="-70" width="140" height="122" rx="18" fill="url(#below)" opacity="0.7" />
          <path d="M-56 -58 H52" stroke="#fff" strokeWidth="7" opacity="0.8" {...round} />
          {cracked && <path d={CRACK} fill="none" stroke="#5b3410" strokeWidth="8" {...round} />}
        </g>
      ))}
      <g fill="none" stroke="#cbb8ff" strokeWidth="5" opacity="0.8" {...round}>
        <path d="M92 218 Q116 176 148 164" /><path d="M116 236 Q132 204 156 192" />
        <path d="M526 196 L534 178 M544 206 L558 192 M550 222 L570 216" stroke="#fff" />
      </g>
      <polygon points="330,142 312,172 324,174 314,200 342,166 328,163 344,144" fill={MARIGOLD} stroke="#8a4b10" strokeWidth="4" {...round} />
      <ellipse cx="470" cy="352" rx="44" ry="10" fill="#1f0f4d" opacity="0.5" />
      <Buddy x={470} y={262} r={52} color={PINK} look={[-0.5, -0.5]} mood="worried" turn={10} />
      <ellipse cx="226" cy="206" rx="62" ry="17" fill="#5b3410" opacity="0.4" />
      <Buddy x={230} y={136} r={74} color={TURQUOISE} look={[0.6, 0.4]} mood="grin" turn={4} />
    </>
  );
}

function SumoArt() {
  const knot = (color: string) => <g transform="translate(-14 -112) scale(0.34)"><Ball color={color} /></g>;
  return (
    <>
      <rect width="600" height="480" fill="#2f97dd" />
      <path d="M0 250 Q150 210 300 236 T600 220 V480 H0 Z" fill="#1f7fc8" />
      <g fill="none" stroke="#bfe8ff" strokeWidth="6" {...round}>
        <path d="M18 330 Q-4 400 60 452" opacity="0.7" /><path d="M40 300 Q20 326 24 352" opacity="0.5" />
        <path d="M582 318 Q606 380 556 440" opacity="0.7" /><path d="M36 196 H92 M470 232 H540 M60 216 H84" opacity="0.5" />
      </g>
      <ellipse cx="300" cy="352" rx="250" ry="98" fill="#8a5527" stroke="#5d3513" strokeWidth="6" />
      <ellipse cx="300" cy="326" rx="250" ry="98" fill="#f0d3a0" stroke="#7b4a20" strokeWidth="6" />
      <ellipse cx="300" cy="325" rx="222" ry="82" fill="none" stroke="#c4935a" strokeWidth="7" />
      <ellipse cx="300" cy="325" rx="212" ry="76" fill="#e7c48c" opacity="0.6" />
      <g fill="none" stroke="#c4935a" strokeWidth="4" opacity="0.7" {...round}>
        <path d="M120 318 Q200 300 262 308" /><path d="M150 352 Q260 374 380 362" /><path d="M360 296 Q430 300 474 318" />
      </g>
      {/* Somebody has just gone in */}
      <g fill="#d6f2ff" stroke="#3aa0dc" strokeWidth="4" {...round}>
        <path d="M388 334 Q380 290 352 276 Q400 276 412 304 Q416 262 452 236 Q440 276 452 300 Q472 270 508 264 Q480 290 488 334 Q440 356 388 334 Z" />
        <circle cx="352" cy="252" r="7" /><circle cx="474" cy="238" r="6" /><circle cx="520" cy="246" r="8" /><circle cx="404" cy="250" r="6" />
      </g>
      <ellipse cx="238" cy="322" rx="84" ry="18" fill="#6b4217" opacity="0.4" />
      <g transform="translate(466 112) rotate(14) scale(0.58)">{knot(LEAF)}<Ball color={LEAF} /><Face look={[-0.6, 0.5]} mood="worried" /></g>
      <path d="M296 88 L306 122 M330 78 L330 112" stroke="#fff" strokeWidth="9" {...round} />
      <polygon points={star(346, 196, 76, 10, 0.55)} fill="#fff" />
      <polygon points={star(346, 196, 60, 10, 0.55)} fill={MARIGOLD} stroke="#e88a12" strokeWidth="4" {...round} />
      <g transform="translate(238 218) rotate(-4) scale(0.9)">{knot(TOMATO)}<Ball color={TOMATO} /><Face look={[0.6, -0.1]} mood="fierce" /></g>
    </>
  );
}

function Apple({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 100})`}>
      <ellipse cx="10" cy="96" rx="90" ry="24" fill="#3c6b1d" opacity="0.35" />
      <path d="M0 -62 Q-52 -96 -86 -46 Q-112 24 -50 88 Q-24 104 0 90 Q24 104 50 88 Q112 24 86 -46 Q52 -96 0 -62 Z" fill={color} style={{ stroke: darker(color) }} strokeWidth="13" />
      <path d="M0 -62 Q-52 -96 -86 -46 Q-112 24 -50 88 Q-24 104 0 90 Q24 104 50 88 Q112 24 86 -46 Q52 -96 0 -62 Z" fill="url(#ball)" />
      <path d="M0 -58 Q2 -96 18 -118" fill="none" stroke="#5b3410" strokeWidth="15" strokeLinecap="round" />
      <path d="M12 -92 Q40 -136 88 -118 Q62 -76 12 -92 Z" fill="#3fa03a" stroke="#1f5f25" strokeWidth="9" {...round} />
    </g>
  );
}

/** A snake's body: outline, colour, bands, and light along the top */
function Body({ path, color, width }: { path: string; color: string; width: number }) {
  return (
    <g fill="none" {...round}>
      <path d={path} style={{ stroke: darker(color) }} strokeWidth={width + 12} />
      <path d={path} stroke={color} strokeWidth={width} />
      <path d={path} style={{ stroke: lighter(color) }} strokeWidth={width} strokeDasharray="30 36" strokeLinecap="butt" opacity="0.55" />
      <path d={path} style={{ stroke: darker(color, 30) }} strokeWidth={width * 0.24} opacity="0.3" transform={`translate(0 ${width * 0.34})`} />
      <path d={path} stroke="#fff" strokeWidth={width * 0.1} opacity="0.45" transform={`translate(0 ${width * -0.3})`} />
    </g>
  );
}

function SnakeArt() {
  const squares = Array.from({ length: 24 }, (_, i) => i).filter((i) => (i + Math.floor(i / 6)) % 2 === 0);
  return (
    <>
      <rect width="600" height="480" fill="#a9d46f" />
      {squares.map((i) => <rect key={i} x={(i % 6) * 100} y={Math.floor(i / 6) * 120} width="100" height="120" fill="#93c658" />)}
      <g stroke="#6ba23c" strokeWidth="5" opacity="0.7" {...round}>
        {[[60, 190], [470, 250], [330, 330], [560, 380], [70, 330]].map(([x, y]) => <path key={x} d={`M${x} ${y} l-6 -14 M${x} ${y} l1 -18 M${x} ${y} l8 -13`} />)}
      </g>
      <Apple x={66} y={76} r={27} color={TOMATO} />
      <Apple x={436} y={24} r={27} color={TOMATO} />
      <Body path="M640 200 H528 Q476 200 476 150 V112" color={MARIGOLD} width={52} />
      <Buddy x={474} y={98} r={44} color={MARIGOLD} look={[-0.7, 0.2]} mood="gasp" />
      <Body path="M-40 410 H330 Q414 410 414 334 Q414 262 330 262 H218 Q142 262 142 190 Q142 126 216 126 H280" color={VIOLET} width={74} />
      <path d="M366 142 H410 L434 126 M410 142 L434 158" fill="none" stroke="#d3202a" strokeWidth="9" {...round} />
      <g transform="translate(296 132) scale(0.74)">
        <ellipse rx="104" ry="84" fill={VIOLET} style={{ stroke: darker(VIOLET) }} strokeWidth="8" />
        <ellipse rx="100" ry="80" fill="url(#ball)" />
        <Face look={[0.9, 0]} mood="grin" />
      </g>
      <Apple x={286} y={342} r={27} color={COBALT} />
      <Apple x={520} y={318} r={29} color={TOMATO} />
    </>
  );
}

function FootballArt() {
  const net = Array.from({ length: 9 }, (_, i) => i);
  const spots: [number, number, number][] = [[0, 0, 0], [66, -14, 72], [22, 64, 20], [-54, 40, 40], [-56, -36, 8], [18, -68, 55]];
  return (
    <>
      <rect width="600" height="480" fill="#5bb551" />
      {[0, 2, 4].map((i) => <path key={i} d={`M${i * 130 - 120} 480 L${i * 110 + 20} 96 H${i * 110 + 130} L${i * 130 + 10} 480 Z`} fill="#4fa647" />)}
      {/* The crowd */}
      <rect width="600" height="84" fill="#2c3566" />
      {Array.from({ length: 30 }, (_, i) => (
        <circle key={i} cx={(i % 15) * 42 + (i > 14 ? 24 : 4)} cy={i > 14 ? 62 : 26} r="17" fill={[COBALT, MARIGOLD, '#fff', COBALT, TOMATO, MARIGOLD, PINK][(i * 5) % 7]} stroke={INK} strokeOpacity="0.35" strokeWidth="3" />
      ))}
      <rect y="80" width="600" height="22" fill="#fff" />
      {[1, 3, 5].map((i) => <rect key={i} x={i * 100} y="80" width="100" height="22" fill={i === 3 ? MARIGOLD : COBALT} />)}
      <ellipse cx="120" cy="420" rx="190" ry="74" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="8" />
      {/* The goal */}
      <path d="M430 92 H640 V370 H470 Z" fill="#2f7a34" opacity="0.55" />
      <g stroke="#fff" strokeOpacity="0.6" strokeWidth="3">
        {net.map((i) => <path key={i} d={`M${432 + i * 24} 96 L${468 + i * 22} 372 M${432 + i * 4.5} ${100 + i * 33} H640`} />)}
      </g>
      <path d="M640 92 H428 V392" fill="none" stroke={INK} strokeOpacity="0.35" strokeWidth="26" {...round} />
      <path d="M640 92 H428 V392" fill="none" stroke="#fff" strokeWidth="18" {...round} />
      <ellipse cx="520" cy="352" rx="60" ry="13" fill="#1f5a27" opacity="0.45" />
      <Buddy x={522} y={276} r={62} color={MARIGOLD} look={[-0.9, -0.3]} mood="gasp" turn={10} />
      {/* The shot */}
      <path d="M196 292 Q270 190 352 176 L366 226 Q292 232 216 318 Z" fill="#fff" opacity="0.45" />
      <path d="M232 274 Q290 212 346 192 L354 214 Q300 228 242 288 Z" fill="#fff" opacity="0.6" />
      <g transform="translate(364 200) scale(0.5)">
        <circle r="97" fill="#fff" stroke={INK} strokeWidth="11" />
        {spots.map(([x, y, turn]) => <polygon key={`${x}`} points={star(0, 0, 34, 5, 0.81)} fill={INK} transform={`translate(${x} ${y}) rotate(${turn})`} />)}
        <circle r="94" fill="url(#ball)" />
      </g>
      <ellipse cx="146" cy="390" rx="92" ry="19" fill="#1f5a27" opacity="0.45" />
      <polygon points={star(228, 300, 50, 9, 0.5)} fill={MARIGOLD} stroke="#fff" strokeWidth="5" {...round} />
      <Buddy x={148} y={290} r={92} color={COBALT} look={[0.9, -0.3]} mood="grin" turn={-8} />
    </>
  );
}

/** A kart from the front, with its wheels on the ground at 0, and its driver */
function KartFront({ x, y, size, color, lean = 0, children }: { x: number; y: number; size: number; color: string; lean?: number; children: ReactNode }) {
  const edge = { stroke: darker(color), strokeWidth: 7, ...round } as const;
  return (
    <g transform={`translate(${x} ${y}) scale(${size}) rotate(${lean})`}>
      <ellipse cy="2" rx="176" ry="24" fill={INK} opacity="0.35" />
      <rect x="-112" y="-236" width="224" height="26" rx="11" fill={color} style={{ stroke: edge.stroke }} strokeWidth="7" />
      <path d="M-62 -206 V-150 M62 -206 V-150" stroke={INK} strokeWidth="14" />
      {[-136, 136].map((side) => (
        <g key={side} transform={`translate(${side} -52)`}>
          <rect x="-34" y="-54" width="68" height="108" rx="24" fill="#2b3050" stroke={INK} strokeWidth="7" />
          <path d="M-20 -34 H20 M-24 -12 H24 M-24 12 H24 M-20 34 H20" stroke="#565d85" strokeWidth="8" {...round} />
        </g>
      ))}
      <g transform="translate(0 -176)">{children}</g>
      <path d="M-104 -30 L-84 -104 Q-78 -122 -58 -122 H58 Q78 -122 84 -104 L104 -30 Z" fill={color} {...edge} style={{ stroke: edge.stroke }} />
      <path d="M-20 -120 H20 L28 -34 H-28 Z" fill="#fff" opacity="0.92" />
      <rect x="-122" y="-46" width="244" height="34" rx="16" fill="#fff" stroke={INK} strokeWidth="7" />
      {[-70, 70].map((side) => <circle key={side} cx={side} cy="-76" r="14" fill="#ffe27a" stroke={INK} strokeWidth="6" />)}
    </g>
  );
}

function KartArt() {
  const helmet = (color: string) => (
    <g>
      <path d="M-103 -22 A104 104 0 0 1 103 -22 Q0 -52 -103 -22 Z" fill="#fff" stroke={INK} strokeWidth="7" {...round} />
      <path d="M-20 -101 Q0 -106 20 -101 L26 -36 Q0 -40 -26 -36 Z" fill={color} />
    </g>
  );
  return (
    <>
      <rect width="600" height="480" fill="#6cc4f7" />
      <circle cx="96" cy="76" r="44" fill="#ffe27a" />
      <g fill="#fff"><ellipse cx="250" cy="70" rx="56" ry="18" /><ellipse cx="226" cy="58" rx="28" ry="20" /><ellipse cx="520" cy="46" rx="60" ry="17" /><ellipse cx="546" cy="34" rx="28" ry="18" /></g>
      <path d="M0 172 Q80 92 190 156 Q300 76 420 150 Q520 96 600 158 V480 H0 Z" fill="#4a9c40" />
      <path d="M0 190 H600 V480 H0 Z" fill="#67bf48" />
      {/* The road, sweeping round from the right */}
      <path d="M-40 480 Q120 250 400 214 Q500 200 470 178 H560 Q640 214 560 262 Q470 320 640 480 Z" fill="#fff" />
      <path d="M0 480 Q150 264 412 224 Q520 206 496 180 H544 Q606 214 534 256 Q432 318 596 480 Z" fill="#5b6076" />
      {[[40, 436, 88, 380], [128, 338, 190, 296], [240, 268, 312, 242]].map(([x1, y1, x2, y2]) => <path key={x1} d={`M${x1! - 34} ${y1} L${x2! - 30} ${y2}`} stroke={TOMATO} strokeWidth="15" />)}
      <path d="M330 470 Q350 360 420 300 M452 270 Q480 250 500 238" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="9" strokeDasharray="44 30" />
      {/* Whoever is in second */}
      <KartFront x={452} y={306} size={0.43} color={MARIGOLD} lean={-5}>
        <Buddy x={0} y={0} r={92} color={MARIGOLD} look={[-0.7, 0.3]} mood="gasp" />{helmet(MARIGOLD)}
      </KartFront>
      <g transform="translate(528 372) rotate(14)">
        <path d="M-36 10 Q-20 -20 0 -34 Q20 -20 36 10 Q16 2 0 -8 Q-16 2 -36 10 Z M0 -30 Q8 0 2 22 Q-10 8 -6 -14 Z" fill="#ffd92e" stroke="#a87400" strokeWidth="5" {...round} />
        <path d="M-5 -32 L-3 -48 H6 L6 -32 Z" fill="#8a5a1e" />
      </g>
      {/* Speed, and then the leader */}
      <g stroke="#fff" strokeOpacity="0.65" strokeWidth="9" strokeLinecap="round"><path d="M18 250 H92" /><path d="M396 340 H452" /><path d="M6 312 H58" /></g>
      <polygon points={star(64, 356, 46, 9, 0.5)} fill={MARIGOLD} stroke="#fff" strokeWidth="5" {...round} />
      <KartFront x={226} y={382} size={0.92} color={COBALT} lean={5}>
        <Buddy x={0} y={0} r={92} color={COBALT} look={[0.5, 0.1]} mood="grin" />{helmet(TOMATO)}
      </KartFront>
    </>
  );
}

const ART: Record<GameId, () => ReactNode> = { paint: PaintArt, potato: PotatoArt, floor: FloorArt, sumo: SumoArt, snake: SnakeArt, football: FootballArt, kart: KartArt };

/** Decorative: whatever shows it also gives the game's name. */
export function GameArt({ game }: { game: GameId }) {
  const Picture = ART[game];
  return (
    <svg className="art" viewBox="0 0 600 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <Shading />
      <Picture />
    </svg>
  );
}
