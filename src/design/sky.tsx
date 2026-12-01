import { memo } from 'react';
import { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { rng } from './random';

/**
 * Shared night-sky motif set (SVG fragments; render inside an <Svg>). Everything here is static, so
 * callers can drop these into memoized layers and keep per-frame work to a handful of nodes.
 */
export const NIGHT = {
  top: '#121A33',
  mid: '#27305C',
  horizon: '#4E5288',
  star: '#FFF4D6',
  moon: '#FFEFC2',
  moonGlow: '#FFE7A3',
  cloud: '#3A4479',
  far: '#1F2748',
  near: '#171E3A',
};

/** Vertical sky gradient filling a rect. `id` must be unique per document. */
export function SkyRect({ id, x = 0, y = 0, w, h, top = NIGHT.top, mid = NIGHT.mid, bottom = NIGHT.horizon }: { id: string; x?: number; y?: number; w: number; h: number; top?: string; mid?: string; bottom?: string }) {
  return (
    <G>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={top} />
          <Stop offset="0.6" stopColor={mid} />
          <Stop offset="1" stopColor={bottom} />
        </LinearGradient>
      </Defs>
      <Rect x={x} y={y} width={w} height={h} fill={`url(#${id})`} />
    </G>
  );
}

/** Four-point sparkle star path centred on (x, y). */
export const fourStarPath = (x: number, y: number, r: number) => {
  const k = r * 0.28;
  return `M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`;
};

export type StarSpec = { x: number; y: number; r: number; o: number; sparkle: boolean };

/** Deterministic star positions inside a box. */
export function makeStars(seed: number, count: number, x0: number, y0: number, w: number, h: number, sparkleRatio = 0.25): StarSpec[] {
  const r = rng(seed);
  return Array.from({ length: count }, () => {
    const sparkle = r() < sparkleRatio;
    return { x: x0 + r() * w, y: y0 + r() * h, r: sparkle ? 1.6 + r() * 1.8 : 0.35 + r() * 0.6, o: 0.35 + r() * 0.6, sparkle };
  });
}

/** Static star field: dots batched into one path, sparkles into another. `scale` multiplies radii. */
export const StarField = memo(function StarField({ stars, scale = 1 }: { stars: StarSpec[]; scale?: number }) {
  const dots = stars
    .filter((s) => !s.sparkle)
    .map((s) => {
      const r = s.r * scale;
      return `M${(s.x - r).toFixed(1)} ${s.y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
    })
    .join('');
  const sparkles = stars
    .filter((s) => s.sparkle)
    .map((s) => fourStarPath(s.x, s.y, s.r * scale))
    .join('');
  return (
    <G>
      <Path d={dots} fill={NIGHT.star} opacity={0.75} />
      <Path d={sparkles} fill={NIGHT.star} opacity={0.55} />
    </G>
  );
});

/** Full moon (with glow) or crescent. */
export function Moon({ id, x, y, r, crescent }: { id: string; x: number; y: number; r: number; crescent?: boolean }) {
  return (
    <G>
      <Defs>
        <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={NIGHT.moonGlow} stopOpacity={0.45} />
          <Stop offset="1" stopColor={NIGHT.moonGlow} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={x} cy={y} r={r * 2.6} fill={`url(#${id})`} />
      {crescent ? (
        // Outer edge: left semicircle. Inner edge: a flatter arc (radius 1.45r) that only bulges 0.4r left.
        <Path d={`M${x} ${y - r} A${r} ${r} 0 0 0 ${x} ${y + r} A${r * 1.45} ${r * 1.45} 0 0 1 ${x} ${y - r} Z`} fill={NIGHT.moon} />
      ) : (
        <G>
          <Circle cx={x} cy={y} r={r} fill={NIGHT.moon} />
          <Circle cx={x - r * 0.3} cy={y + r * 0.15} r={r * 0.22} fill="#EADBB0" opacity={0.6} />
          <Circle cx={x + r * 0.35} cy={y - r * 0.3} r={r * 0.14} fill="#EADBB0" opacity={0.6} />
        </G>
      )}
    </G>
  );
}

/** Puffy cloud built from overlapping ellipses; (x, y) is the base centre. */
export function Cloud({ x, y, s, color = NIGHT.cloud, opacity = 0.55 }: { x: number; y: number; s: number; color?: string; opacity?: number }) {
  return (
    <G opacity={opacity}>
      <Ellipse cx={x} cy={y - s * 0.35} rx={s} ry={s * 0.35} fill={color} />
      <Circle cx={x - s * 0.45} cy={y - s * 0.45} r={s * 0.38} fill={color} />
      <Circle cx={x + s * 0.1} cy={y - s * 0.7} r={s * 0.5} fill={color} />
      <Circle cx={x + s * 0.6} cy={y - s * 0.45} r={s * 0.32} fill={color} />
    </G>
  );
}

/** Rolling hill silhouette from x0..x1 whose bottom edge sits at `baseY`. */
export function Hills({ x0, x1, baseY, height, color, seed = 1 }: { x0: number; x1: number; baseY: number; height: number; color: string; seed?: number }) {
  const r = rng(seed);
  const n = 5;
  const step = (x1 - x0) / n;
  let d = `M${x0} ${baseY} L${x0} ${baseY - height * (0.4 + r() * 0.4)}`;
  for (let i = 0; i < n; i++) {
    const xa = x0 + step * (i + 0.5);
    const xb = x0 + step * (i + 1);
    d += ` Q${xa.toFixed(1)} ${(baseY - height * (0.8 + r() * 0.5)).toFixed(1)} ${xb.toFixed(1)} ${(baseY - height * (0.3 + r() * 0.4)).toFixed(1)}`;
  }
  d += ` L${x1} ${baseY} Z`;
  return <Path d={d} fill={color} />;
}

/** Palm tree silhouette; (x, y) is the trunk base, `s` its height. */
export function Palm({ x, y, s, color }: { x: number; y: number; s: number; color: string }) {
  const tx = x + s * 0.12;
  const ty = y - s;
  const frond = (dx: number, dy: number) => `M${tx} ${ty} Q${tx + dx * 0.5} ${ty + dy * 0.2 - s * 0.18} ${tx + dx} ${ty + dy} Q${tx + dx * 0.45} ${ty + dy * 0.1 - s * 0.05} ${tx} ${ty} Z`;
  return (
    <G>
      <Path d={`M${x - s * 0.035} ${y} Q${x + s * 0.02} ${y - s * 0.55} ${tx - s * 0.02} ${ty} L${tx + s * 0.02} ${ty} Q${x + s * 0.08} ${y - s * 0.55} ${x + s * 0.035} ${y} Z`} fill={color} />
      <Path d={[frond(-s * 0.5, s * 0.22), frond(s * 0.5, s * 0.2), frond(-s * 0.35, -s * 0.05), frond(s * 0.38, -s * 0.06), frond(-s * 0.15, s * 0.3), frond(s * 0.2, s * 0.32)].join('')} fill={color} />
    </G>
  );
}

/** Distant castle silhouette; (x, y) is the bottom-left corner, `s` a unit size. */
export function CastleSilhouette({ x, y, s, color }: { x: number; y: number; s: number; color: string }) {
  const tower = (tx: number, w: number, h: number) => {
    const top = y - h;
    const m = w / 5;
    return `M${tx} ${y}V${top}h${m}v${-m}h${m}v${m}h${m}v${-m}h${m}v${m}h${m}V${y}Z`;
  };
  return (
    <G>
      <Path d={[tower(x, s * 2, s * 5), tower(x + s * 2, s * 4, s * 3), tower(x + s * 6, s * 2.4, s * 6.5), tower(x + s * 8.4, s * 3.6, s * 3.4), tower(x + s * 12, s * 1.8, s * 4.6)].join('')} fill={color} />
      <Path d={`M${x + s * 7.2} ${y - s * 6.5 - s * 0.48}l${s * 0.0} ${-s * 2}l${s * 1.1} ${s * 0.5}l${-s * 1.1} ${s * 0.5}Z`} fill={color} />
    </G>
  );
}

/** Round-canopy tree silhouette. */
export function Tree({ x, y, s, color }: { x: number; y: number; s: number; color: string }) {
  return (
    <G>
      <Rect x={x - s * 0.06} y={y - s * 0.5} width={s * 0.12} height={s * 0.5} fill={color} />
      <Circle cx={x} cy={y - s * 0.65} r={s * 0.3} fill={color} />
      <Circle cx={x - s * 0.2} cy={y - s * 0.5} r={s * 0.22} fill={color} />
      <Circle cx={x + s * 0.2} cy={y - s * 0.52} r={s * 0.22} fill={color} />
    </G>
  );
}
