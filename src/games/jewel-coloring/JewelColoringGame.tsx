import { Stack } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { Animated, Easing, PanResponder, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ChunkyButton, GameHeader, GameScreen, IconPill, PressableScale, ResultOverlay } from '@/design/components';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { playSound } from '@/design/sound';
import { colors, darken, lighten, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { getProgress, recordLevelStars, recordWin, updateProgress, useProgress, useThemeMode } from '@/storage/store';
import { ARTWORKS, buildArt, decodePainted, encodePainted, type BuiltArt } from './artworks';

const ID = 'jewel';
/** Fixed dark ink for numbers on the (always light, paper-like) canvas and pale gems. */
const CANVAS_INK = '#1D2333';
const UI = {
  light: { bg: '#F1ECFB', accent: '#6A4FB6', frame: '#FFFFFF', frameLine: '#DCD3F2' },
  dark: { bg: '#15121F', accent: '#B9A3F5', frame: '#2A2540', frameLine: '#3D355A' },
} as const;
const SWATCH = 46;
const SWATCH_GAP = 10;

/* ------------------------------------------------------------------ */
/* Board store: mutable, with one listener per cell so painting a cell  */
/* re-renders exactly that cell (never the whole grid).                 */
/* ------------------------------------------------------------------ */

type Shade = { base: string; light: string; dark: string; tint: string; onBase: string };

type Store = {
  level: number;
  art: BuiltArt;
  shades: Shade[];
  painted: Uint8Array;
  /** Cells painted this session → pop in when they mount. */
  anim: Uint8Array;
  done: number[];
  total: number;
  sel: number;
  listeners: ((() => void) | undefined)[];
  dirty: boolean;
};

function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

function shadeOf(hex: string): Shade {
  const lum = luminance(hex);
  return {
    base: hex,
    light: lighten(hex, 0.5),
    dark: darken(hex, lum > 0.85 ? 0.2 : 0.32),
    // Very pale colours get a cool tint so highlighted cells still stand out.
    tint: lum > 0.82 ? '#CFDDFB' : lighten(hex, 0.55),
    onBase: lum > 0.6 ? CANVAS_INK : '#FFFFFF',
  };
}

type JewelExtra = { jewel?: Record<string, string>; jewelPct?: Record<string, number> };

function firstIncomplete(s: Pick<Store, 'art' | 'done'>, from: number) {
  const k = s.art.byColor.length;
  for (let j = 0; j < k; j++) {
    const c = (from + j) % k;
    if (s.done[c] < s.art.byColor[c].length) return c;
  }
  return from;
}

function createStore(level: number): Store {
  const art = buildArt(ARTWORKS[level]);
  const saved = (getProgress(ID).extra as JewelExtra | undefined)?.jewel?.[String(level)];
  const painted = decodePainted(saved, art.n);
  const done = art.byColor.map(() => 0);
  let total = 0;
  for (let i = 0; i < art.n; i++) {
    if (painted[i]) {
      done[art.cells[i]]++;
      total++;
    }
  }
  const s: Store = {
    level,
    art,
    shades: art.colors.map(shadeOf),
    painted,
    anim: new Uint8Array(art.n),
    done,
    total,
    sel: 0,
    listeners: new Array(art.n).fill(undefined),
    dirty: false,
  };
  s.sel = firstIncomplete(s, 0);
  return s;
}

function cellSnapshot(s: Store, i: number) {
  if (s.painted[i]) return 1;
  return s.art.cells[i] === s.sel ? 2 : 0;
}

function notify(s: Store, i: number) {
  s.listeners[i]?.();
}

function subscribeCell(s: Store, i: number, l: () => void) {
  s.listeners[i] = l;
  return () => {
    if (s.listeners[i] === l) s.listeners[i] = undefined;
  };
}

/** Event-time throttle (kept outside components: handlers only). */
const lastAt: Record<string, number> = {};
function throttled(key: string, ms: number) {
  const t = Date.now();
  if (t - (lastAt[key] ?? 0) < ms) return false;
  lastAt[key] = t;
  return true;
}

/* ------------------------------------------------------------------ */
/* Cells                                                               */
/* ------------------------------------------------------------------ */

/** A faceted "drill": mitred bevel borders (light top-left, dark bottom-right) + a sparkle. */
const Gem = memo(function Gem({ size, sh, animate }: { size: number; sh: Shade; animate: boolean }) {
  const scale = useRef(new Animated.Value(animate ? 0.25 : 1)).current;
  useEffect(() => {
    if (animate) Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 24, bounciness: 14 }).start();
  }, [animate, scale]);
  const inner = size - 1;
  const bevel = Math.max(2, Math.round(size * 0.2));
  const spark = Math.max(2, size * 0.17);
  return (
    <Animated.View
      style={{
        width: inner,
        height: inner,
        margin: 0.5,
        borderRadius: Math.max(2, size * 0.14),
        backgroundColor: sh.base,
        borderWidth: bevel,
        borderTopColor: sh.light,
        borderLeftColor: sh.light,
        borderBottomColor: sh.dark,
        borderRightColor: sh.dark,
        transform: [{ scale }],
      }}
    >
      <View
        style={{
          position: 'absolute',
          top: -bevel * 0.35,
          left: -bevel * 0.35,
          width: spark,
          height: spark,
          borderRadius: spark / 2,
          backgroundColor: '#FFFFFF',
          opacity: 0.9,
        }}
      />
    </Animated.View>
  );
});

const Cell = memo(function Cell({ store, i, size }: { store: Store; i: number; size: number }) {
  const subscribe = useCallback((l: () => void) => subscribeCell(store, i, l), [store, i]);
  const snap = useSyncExternalStore(subscribe, () => cellSnapshot(store, i));
  const c = store.art.cells[i];
  const sh = store.shades[c];
  if (snap === 1) {
    return (
      <View style={{ width: size, height: size }}>
        <Gem size={size} sh={sh} animate={store.anim[i] === 1} />
      </View>
    );
  }
  const hl = snap === 2;
  const r = Math.floor(i / store.art.w);
  const checker = (r + (i % store.art.w)) % 2 === 0;
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: hl ? sh.tint : checker ? '#FFFFFF' : '#F3F4F9',
        borderWidth: hl ? 0.5 : 0,
        borderColor: hl ? darken(sh.tint, 0.18) : undefined,
      }}
    >
      <Text
        allowFontScaling={false}
        style={{
          fontSize: Math.max(7, size * (c >= 9 ? 0.38 : 0.44)),
          fontWeight: hl ? '900' : '700',
          color: hl ? CANVAS_INK : '#A5ACBD',
        }}
      >
        {c + 1}
      </Text>
    </View>
  );
});

/** Memoized grid: props never change while painting, so it renders once per artwork. */
const Grid = memo(function Grid({ store, size }: { store: Store; size: number }) {
  const { w, h, n } = store.art;
  return (
    <View style={{ width: w * size, height: h * size, flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: n }, (_, i) => (
        <Cell key={i} store={store} i={i} size={size} />
      ))}
    </View>
  );
});

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

const Swatch = memo(function Swatch({
  idx,
  sh,
  name,
  left,
  selected,
  onPick,
  ink,
  soft,
}: {
  idx: number;
  sh: Shade;
  name: string;
  left: number;
  selected: boolean;
  onPick: (i: number) => void;
  /** Theme colours passed explicitly so the memoized swatch updates on a theme switch. */
  ink: string;
  soft: string;
}) {
  const complete = left === 0;
  return (
    <PressableScale haptic="select" onPress={() => onPick(idx)} accessibilityLabel={`Colour ${idx + 1}, ${name}, ${complete ? 'complete' : `${left} left`}`}>
      <View style={{ alignItems: 'center', width: SWATCH + 4 }}>
        <View style={[styles.swatchRing, selected && { borderColor: ink, transform: [{ scale: 1.08 }] }]}>
          <View
            style={{
              width: SWATCH - 8,
              height: SWATCH - 8,
              borderRadius: (SWATCH - 8) / 2,
              backgroundColor: sh.base,
              borderWidth: 4,
              borderTopColor: sh.light,
              borderLeftColor: sh.light,
              borderBottomColor: sh.dark,
              borderRightColor: sh.dark,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: complete && !selected ? 0.55 : 1,
            }}
          >
            <Text allowFontScaling={false} style={{ fontWeight: '900', fontSize: 15, color: sh.onBase }}>
              {complete ? '✓' : idx + 1}
            </Text>
          </View>
        </View>
        <Text allowFontScaling={false} style={[styles.swatchCount, { color: complete ? colors.green : soft }]}>
          {complete ? 'done' : left}
        </Text>
      </View>
    </PressableScale>
  );
});

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function JewelColoringGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  const ui = UI[useThemeMode()];
  const { width, height } = useWindowDimensions();
  const [level, setLevel] = useState(() => Math.min(initialLevel ?? progress.level, ARTWORKS.length - 1));
  const [, setTick] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const shimmer = useRef(new Animated.Value(0)).current;
  const paletteRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const storeRef = useRef<Store | null>(null);
  if (!storeRef.current || storeRef.current.level !== level) storeRef.current = createStore(level);
  const store = storeRef.current;
  const def = ARTWORKS[level];
  const { art } = store;

  const fx = useRef({ saveTimer: null as ReturnType<typeof setTimeout> | null, winTimer: null as ReturnType<typeof setTimeout> | null });

  const cell = Math.max(10, Math.floor(Math.min((Math.min(width, 560) - 28) / art.w, (height - 330) / art.h, 36)));
  const boardW = art.w * cell;
  const boardH = art.h * cell;

  /* ---------- persistence ---------- */
  const save = (s: Store) => {
    if (fx.current.saveTimer) clearTimeout(fx.current.saveTimer);
    fx.current.saveTimer = null;
    if (!s.dirty) return;
    s.dirty = false;
    const key = String(s.level);
    const pct = Math.round((s.total / s.art.n) * 100);
    const hex = encodePainted(s.painted);
    updateProgress(ID, (p) => {
      const ex = (p.extra ?? {}) as JewelExtra & Record<string, unknown>;
      return { extra: { ...ex, jewel: { ...ex.jewel, [key]: hex }, jewelPct: { ...ex.jewelPct, [key]: pct } } };
    });
  };
  const scheduleSave = (s: Store) => {
    if (fx.current.saveTimer) return;
    fx.current.saveTimer = setTimeout(() => save(s), 1500);
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    const f = fx.current;
    const sr = storeRef;
    const sv = saveRef;
    return () => {
      if (f.winTimer) clearTimeout(f.winTimer);
      if (sr.current) sv.current(sr.current);
    };
  }, []);

  /* ---------- selection ---------- */
  const select = (c: number) => {
    const s = storeRef.current;
    if (!s || c === s.sel) return;
    const prev = s.sel;
    s.sel = c;
    for (const i of s.art.byColor[prev]) notify(s, i);
    for (const i of s.art.byColor[c]) notify(s, i);
    paletteRef.current?.scrollTo({ x: Math.max(0, c * (SWATCH + 4 + SWATCH_GAP) - (width - SWATCH) / 2), animated: true });
    setTick((t) => t + 1);
  };
  const selectRef = useRef(select);
  selectRef.current = select;
  const onPick = useCallback((c: number) => {
    playSound('select', { volume: 0.5, throttleMs: 60 });
    selectRef.current(c);
  }, []);

  /* ---------- painting ---------- */
  const complete = (s: Store) => {
    recordWin(ID, { unlockLevel: s.level + 1, score: s.level + 1 });
    recordLevelStars(ID, s.level, 3);
    save(s);
    haptics.success();
    playSound('coin', { volume: 0.8 });
    shimmer.setValue(0);
    Animated.timing(shimmer, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
    if (fx.current.winTimer) clearTimeout(fx.current.winTimer);
    fx.current.winTimer = setTimeout(() => setShowResult(true), 1250);
  };

  /** Paints cell i with `color`; returns true if something changed. */
  const paint = (s: Store, i: number, color: number): boolean => {
    if (i < 0 || i >= s.art.n || s.painted[i]) return false;
    const c = s.art.cells[i];
    if (c !== color) return false;
    s.painted[i] = 1;
    s.anim[i] = 1;
    s.done[c]++;
    s.total++;
    s.dirty = true;
    notify(s, i);
    if (throttled('tick', 40)) haptics.select();
    playSound('pop', { volume: 0.3, throttleMs: 70 });
    if (s.total === s.art.n) {
      complete(s);
    } else if (s.done[c] === s.art.byColor[c].length) {
      haptics.success();
      playSound('success', { volume: 0.7 });
      select(firstIncomplete(s, c + 1));
    }
    scheduleSave(s);
    return true;
  };

  const drag = useRef({ x0: 0, y0: 0, r: -1, c: -1, color: 0, moved: false });
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const cellRef = useRef(cell);
  cellRef.current = cell;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const s = storeRef.current;
          if (!s) return;
          const cs = cellRef.current;
          const { locationX: x, locationY: y } = e.nativeEvent;
          const r = Math.floor(y / cs);
          const c = Math.floor(x / cs);
          const d = drag.current;
          d.x0 = x;
          d.y0 = y;
          d.r = r;
          d.c = c;
          d.color = s.sel;
          d.moved = false;
          let changed = false;
          if (r >= 0 && r < s.art.h && c >= 0 && c < s.art.w) {
            const i = r * s.art.w + c;
            changed = paintRef.current(s, i, d.color);
            if (!changed && !s.painted[i] && throttled('wrong', 250)) haptics.light();
          }
          if (changed) setTick((t) => t + 1);
        },
        onPanResponderMove: (_, gs) => {
          const s = storeRef.current;
          if (!s) return;
          const cs = cellRef.current;
          const d = drag.current;
          const r1 = Math.floor((d.y0 + gs.dy) / cs);
          const c1 = Math.floor((d.x0 + gs.dx) / cs);
          if (r1 === d.r && c1 === d.c) return;
          d.moved = true;
          // Walk every cell between the last sample and this one so fast swipes don't skip gems.
          const steps = Math.max(Math.abs(r1 - d.r), Math.abs(c1 - d.c));
          let changed = false;
          for (let k = 1; k <= steps; k++) {
            const r = Math.round(d.r + ((r1 - d.r) * k) / steps);
            const c = Math.round(d.c + ((c1 - d.c) * k) / steps);
            if (r < 0 || r >= s.art.h || c < 0 || c >= s.art.w) continue;
            if (paintRef.current(s, r * s.art.w + c, d.color)) changed = true;
          }
          d.r = r1;
          d.c = c1;
          if (changed) setTick((t) => t + 1);
        },
        onPanResponderRelease: () => {
          const s = storeRef.current;
          if (s && s.total < s.art.n) saveRef.current(s);
        },
        onPanResponderTerminate: () => {
          const s = storeRef.current;
          if (s) saveRef.current(s);
        },
      }),
    [],
  );

  /* ---------- level flow ---------- */
  const goLevel = (lv: number) => {
    save(store);
    if (fx.current.winTimer) clearTimeout(fx.current.winTimer);
    shimmer.setValue(0);
    setShowResult(false);
    setLevel(lv);
  };

  const resetArt = () => {
    const s = store;
    s.painted.fill(0);
    s.anim.fill(0);
    s.done = s.done.map(() => 0);
    s.total = 0;
    s.sel = 0;
    s.dirty = true;
    for (let i = 0; i < s.art.n; i++) notify(s, i);
    save(s);
    if (fx.current.winTimer) clearTimeout(fx.current.winTimer);
    shimmer.setValue(0);
    setConfirmReset(false);
    setShowResult(false);
    setTick((t) => t + 1);
    paletteRef.current?.scrollTo({ x: 0, animated: true });
    haptics.medium();
  };

  const pct = store.total === art.n ? 100 : Math.floor((store.total / art.n) * 100);
  const isDone = store.total === art.n;
  const isLast = level >= ARTWORKS.length - 1;
  const selLeft = art.byColor[store.sel].length - store.done[store.sel];

  return (
    <GameScreen
      bg={ui.bg}
      header={
        <GameHeader
          title="Jewel Coloring"
          subtitle={`${def.emoji} ${def.name} · ${level + 1}/${ARTWORKS.length}`}
          right={<IconPill glyph="↻" label="Reset artwork" onPress={() => setConfirmReset(true)} />}
          help={HELP.jewel}
        />
      }
    >
      {/* Drags paint cells — don't let them trigger the iOS back swipe. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <StageHud stage={level + 1} progress={pct / 100} right={<Text style={[styles.pct, { color: ui.accent }]}>{pct}%</Text>} />

      <View style={styles.center}>
        <View style={[styles.frame, { backgroundColor: ui.frame, borderColor: ui.frameLine }]}>
          <View style={{ width: boardW, height: boardH, overflow: 'hidden', borderRadius: 8 }} {...responder.panHandlers}>
            <View pointerEvents="none">
              <Grid key={level} store={store} size={cell} />
            </View>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.shimmer,
                {
                  height: boardH * 1.6,
                  top: -boardH * 0.3,
                  opacity: shimmer.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }),
                  transform: [
                    { translateX: shimmer.interpolate({ inputRange: [0, 1], outputRange: [-boardW * 0.6, boardW * 1.3] }) },
                    { rotate: '20deg' },
                  ],
                },
              ]}
            />
          </View>
        </View>

        <View style={[styles.infoRow, { backgroundColor: colors.card }]}>
          {isDone ? (
            <Text style={[styles.info, { color: colors.ink }]}>✨ Masterpiece complete!</Text>
          ) : (
            <>
              <View style={[styles.infoDot, { backgroundColor: store.shades[store.sel].base }]} />
              <Text style={[styles.info, { color: colors.ink }]} numberOfLines={1}>
                #{store.sel + 1} {art.names[store.sel]} · {selLeft} left
              </Text>
            </>
          )}
        </View>
      </View>

      <View style={{ flex: 1 }} />

      {isDone ? (
        <View style={styles.doneBar}>
          <ChunkyButton label="Repaint" color={colors.card} textColor={colors.inkSoft} onPress={() => setConfirmReset(true)} style={{ flex: 1 }} />
          {!isLast ? <ChunkyButton label="Next artwork" icon="💎" onPress={() => goLevel(level + 1)} style={{ flex: 1.4 }} /> : null}
        </View>
      ) : (
        <ScrollView
          ref={paletteRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.palette}
          style={{ flexGrow: 0 }}
        >
          {art.colors.map((_, i) => (
            <Swatch
              key={`${level}:${i}`}
              idx={i}
              sh={store.shades[i]}
              name={art.names[i]}
              left={art.byColor[i].length - store.done[i]}
              selected={i === store.sel}
              onPick={onPick}
              ink={colors.ink}
              soft={colors.inkSoft}
            />
          ))}
        </ScrollView>
      )}

      {confirmReset ? (
        <View style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: colors.scrim }]}>
          <View style={[styles.confirmCard, { backgroundColor: colors.card }]}>
            <Text style={[styles.confirmTitle, { color: colors.ink }]}>Start {def.name} over?</Text>
            <Text style={[styles.confirmBody, { color: colors.inkSoft }]}>All placed jewels on this artwork will be cleared.</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, alignSelf: 'stretch' }}>
              <ChunkyButton label="Cancel" color={colors.card} textColor={colors.inkSoft} onPress={() => setConfirmReset(false)} style={{ flex: 1 }} />
              <ChunkyButton label="Reset" color={colors.red} onPress={resetArt} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      ) : null}

      <ResultOverlay
        visible={showResult}
        kind="win"
        title="Dazzling!"
        message={`${def.emoji} ${def.name} is fully jewelled.`}
        stats={[
          { label: 'Jewels', value: art.n },
          { label: 'Colours', value: art.colors.length },
          { label: 'Artwork', value: `${level + 1}/${ARTWORKS.length}` },
        ]}
        primary={isLast ? { label: 'Admire it', onPress: () => setShowResult(false) } : { label: 'Next artwork', onPress: () => goLevel(level + 1) }}
        secondary={isLast ? undefined : { label: 'Admire it', onPress: () => setShowResult(false) }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  pct: { fontWeight: '900', fontSize: 16 },
  center: { alignItems: 'center', marginTop: 4 },
  frame: {
    padding: 5,
    borderRadius: radius.md,
    borderWidth: 2,
    borderBottomWidth: 5,
  },
  shimmer: { position: 'absolute', left: 0, width: 46, backgroundColor: 'rgba(255,255,255,0.6)' },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    maxWidth: '92%',
  },
  infoDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: 'rgba(0,0,0,0.15)' },
  info: { fontWeight: '800', fontSize: 13, flexShrink: 1 },
  palette: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4, gap: SWATCH_GAP },
  swatchRing: {
    width: SWATCH,
    height: SWATCH,
    borderRadius: SWATCH / 2,
    borderWidth: 3,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchCount: { marginTop: 3, fontSize: 11, fontWeight: '900' },
  doneBar: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 8 },
  scrim: { justifyContent: 'center', padding: 24, zIndex: 50 },
  confirmCard: { borderRadius: radius.xl, padding: 20, alignItems: 'center' },
  confirmTitle: { fontSize: 20, fontWeight: '900', textAlign: 'center' },
  confirmBody: { fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 6 },
});
