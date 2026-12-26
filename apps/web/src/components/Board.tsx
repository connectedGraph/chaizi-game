import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { BASELINE, clientToGlyph, pickStroke, strokeKey } from '@chaizi/core';
import { glyphs } from '../data';
import { sfxSelect } from '../audio';

type Props = {
  chars: string[];
  selected: Set<number>;
  glow: Set<number>;
  locked: boolean;
  onPaint: (ci: number, si: number, on: boolean) => void;
};

function GlyphCell({
  ch,
  ci,
  selected,
  glow,
  locked,
  onPaint,
}: {
  ch: string;
  ci: number;
  selected: Set<number>;
  glow: Set<number>;
  locked: boolean;
  onPaint: (ci: number, si: number, on: boolean) => void;
}) {
  const g = glyphs[ch];
  const svgRef = useRef<SVGSVGElement>(null);
  const modeRef = useRef<'add' | 'del' | null>(null);

  function pick(ev: ReactPointerEvent<SVGSVGElement>): number {
    const svg = svgRef.current;
    if (!svg) return -1;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return -1;
    const p = clientToGlyph(ev.clientX, ev.clientY, rect);
    const vy = BASELINE - p.y;
    if (p.x < -40 || p.x > 1064 || vy < -40 || vy > 1064) return -1;
    return pickStroke(p, g);
  }

  return (
    <div className={`cell${glow.size && g.m.some((_, i) => glow.has(strokeKey(ci, i))) ? ' has-glow' : ''}`}>
      <svg
        ref={svgRef}
        viewBox="0 0 1024 1024"
        onPointerDown={(ev) => {
          if (locked) return;
          const i = pick(ev);
          if (i < 0) return;
          ev.preventDefault();
          const on = !selected.has(strokeKey(ci, i));
          modeRef.current = on ? 'add' : 'del';
          try {
            ev.currentTarget.setPointerCapture(ev.pointerId);
          } catch {
            /* synthetic events have no active pointer */
          }
          sfxSelect();
          onPaint(ci, i, on);
        }}
        onPointerMove={(ev) => {
          if (locked || !modeRef.current) return;
          const i = pick(ev);
          if (i < 0) return;
          if (selected.has(strokeKey(ci, i)) === (modeRef.current === 'add')) return;
          sfxSelect();
          onPaint(ci, i, modeRef.current === 'add');
        }}
        onPointerUp={() => {
          modeRef.current = null;
        }}
        onPointerCancel={() => {
          modeRef.current = null;
        }}
        onLostPointerCapture={() => {
          modeRef.current = null;
        }}
      >
        <g transform={`scale(1,-1) translate(0,-${BASELINE})`}>
          {g.s.map((d, i) => {
            const k = strokeKey(ci, i);
            const cls = `st${selected.has(k) ? ' sel' : ''}${glow.has(k) ? ' glow' : ''}`;
            return <path key={i} d={d} className={cls} />;
          })}
        </g>
      </svg>
    </div>
  );
}

export default function Board({ chars, selected, glow, locked, onPaint }: Props) {
  return (
    <div className={`board n${chars.length}`}>
      {chars.map((ch, ci) => (
        <GlyphCell key={ci} ch={ch} ci={ci} selected={selected} glow={glow} locked={locked} onPaint={onPaint} />
      ))}
    </div>
  );
}
