import { memo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { fourStarPath } from './sky';

/**
 * Shared in-game HUD: a glossy "Stage N" pill and a star-progress bar (stars light up at ⅓, ⅔ and
 * 100 %). Used by Pin Pull, Tower Climb, Squad Runner and Voxel Smash.
 */

const PILL_H = 30;

export const StagePill = memo(function StagePill({ stage }: { stage: number }) {
  const label = `Stage ${stage}`;
  const w = 26 + label.length * 9.2;
  return (
    <View style={{ width: w, height: PILL_H, justifyContent: 'center', alignItems: 'center' }}>
      <Svg width={w} height={PILL_H} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="hudPill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#62B6FF" />
            <Stop offset="0.55" stopColor="#2F7BEA" />
            <Stop offset="1" stopColor="#1C55BF" />
          </LinearGradient>
        </Defs>
        <Rect x={1} y={2.5} width={w - 2} height={PILL_H - 3} rx={(PILL_H - 3) / 2} fill="#0E2C66" />
        <Rect x={1} y={1} width={w - 2} height={PILL_H - 4} rx={(PILL_H - 4) / 2} fill="url(#hudPill)" stroke="#FFFFFF" strokeWidth={2} />
        <Rect x={9} y={4} width={w - 18} height={7} rx={3.5} fill="#FFFFFF" opacity={0.32} />
      </Svg>
      <Text style={styles.pillText}>{label}</Text>
    </View>
  );
});

export const StarProgress = memo(function StarProgress({ value, width = 132 }: { value: number; width?: number }) {
  const v = Math.max(0, Math.min(1, value));
  const h = 22;
  const ty = 9;
  const th = 9;
  const inner = width - 4;
  return (
    <Svg width={width} height={h}>
      <Defs>
        <LinearGradient id="hudFill" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#25C6E8" />
          <Stop offset="1" stopColor="#4BE08A" />
        </LinearGradient>
      </Defs>
      <Rect x={1} y={ty} width={width - 2} height={th} rx={th / 2} fill="rgba(8,14,36,0.6)" stroke="#FFFFFF" strokeWidth={1.5} />
      {v > 0 ? <Rect x={2.5} y={ty + 1.5} width={Math.max(th - 3, (inner - 1) * v)} height={th - 3} rx={(th - 3) / 2} fill="url(#hudFill)" /> : null}
      {v > 0 ? <Rect x={4} y={ty + 2} width={Math.max(0, (inner - 4) * v)} height={1.6} rx={0.8} fill="#FFFFFF" opacity={0.45} /> : null}
      {[1 / 3, 2 / 3, 1].map((m, i) => {
        const x = Math.min(width - 7, 2 + inner * m);
        const lit = v >= m - 1e-6;
        return <Path key={i} d={fourStarPath(x, ty + th / 2 - 1, lit ? 6.5 : 5)} fill={lit ? '#FFD53D' : '#AEB6CC'} stroke={lit ? '#B8860B' : '#5E6782'} strokeWidth={0.9} />;
      })}
    </Svg>
  );
});

/** Stage pill + star bar row; `right` is an optional trailing slot (counters, weapon chip…). */
export function StageHud({ stage, progress, right }: { stage: number; progress: number; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <StagePill stage={stage} />
      <StarProgress value={progress} />
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 15,
    marginTop: -2,
    textShadowColor: '#0E2C66',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 1,
  },
});
