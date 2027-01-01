import { Buddy, Shading } from './Buddy.tsx';
import { INK, PAINTS } from './paints.ts';

/** The name of the site, as a badge. Whatever shows it has to give the name in words too. */
export function Logo() {
  const word = { textAnchor: 'middle', fontFamily: "'Lilita One', 'Rubik Variable', sans-serif", strokeLinejoin: 'round' } as const;
  const words = (fills: [string, string], width: number) => (
    <g stroke={INK} strokeWidth={width} paintOrder="stroke">
      <text {...word} x="180" y="100" fontSize="68" textLength="318" lengthAdjust="spacingAndGlyphs" fill={fills[0]}>MASHOOD’S</text>
      <text {...word} x="180" y="164" fontSize="72" textLength="198" lengthAdjust="spacingAndGlyphs" fill={fills[1]}>ARENA</text>
    </g>
  );
  return (
    <svg className="logo-art" viewBox="0 -16 360 200" aria-hidden="true">
      <Shading />
      <g stroke={INK} strokeWidth="6" strokeLinejoin="round" transform="translate(0 -12)">
        <path d="M144 46 L136 12 L160 26 L180 2 L200 26 L224 12 L216 46 Q180 38 144 46 Z" fill="#ffe07a" />
        <circle cx="180" cy="31" r="5.5" fill={PAINTS[2]} strokeWidth="3" />
      </g>
      {/* Once lower down, for thickness */}
      <g transform="translate(0 7)">{words([INK, INK], 24)}</g>
      {words(['#fff', '#ffc22e'], 20)}
      <Buddy x={48} y={142} r={33} color={PAINTS[0]} look={[0.6, 0]} mood="grin" turn={-8} />
      <Buddy x={312} y={142} r={33} color={PAINTS[5]} look={[-0.6, 0]} mood="grin" turn={8} />
    </svg>
  );
}
