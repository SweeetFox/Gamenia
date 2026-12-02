import { Stack } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ChunkyButton, GameHeader, GameScreen, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { playSound } from '@/design/sound';
import { colors, darken, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { getProgress, recordPlay, recordScore, recordWin, updateProgress, useProgress, useThemeMode } from '@/storage/store';
import { GOAL, isValidState, maxTile, newGame, step, type Dir, type GameState, type Mode, type Tile } from './logic';

const ID = 'g2048';
const SLIDE_MS = 110;
const SWIPE_PX = 20;
const LIP = 5;

/* ------------------------------- persistence ------------------------------- */

function savedMode(): Mode {
  return getProgress(ID).extra?.mode === 'quick' ? 'quick' : 'classic';
}

function loadGame(mode: Mode): GameState {
  const s = getProgress(ID).extra?.[mode];
  return isValidState(s) ? s : newGame();
}

function saveGame(mode: Mode, game: GameState) {
  updateProgress(ID, (p) => ({ extra: { ...p.extra, mode, [mode]: game } }));
}

/** Clears per-move animation flags (used when restoring an undo snapshot). */
const calm = (g: GameState): GameState => ({
  ...g,
  tiles: g.tiles.map(({ id, value, row, col }) => ({ id, value, row, col })),
});

/* --------------------------------- visuals --------------------------------- */

const TILE_COLORS: Record<number, [bg: string, fg: string]> = {
  2: ['#FFF4DC', '#7A5B35'],
  4: ['#FFE4A6', '#7A5B35'],
  8: ['#FFB55E', '#FFFFFF'],
  16: ['#FF9442', '#FFFFFF'],
  32: ['#FF7646', '#FFFFFF'],
  64: ['#FF4B4B', '#FFFFFF'],
  128: ['#FFCF33', '#FFFFFF'],
  256: ['#FFC000', '#FFFFFF'],
  512: ['#FFA600', '#FFFFFF'],
  1024: ['#1CB0F6', '#FFFFFF'],
  2048: ['#58CC02', '#FFFFFF'],
  4096: ['#CE82FF', '#FFFFFF'],
};
const tileColors = (v: number): [string, string] => TILE_COLORS[v] ?? ['#2B3247', '#FFFFFF'];

/** Warm "wooden" chrome around the board, per theme (tiles stay the same in both). */
const CHROME = {
  light: {
    bg: '#FBF5EA',
    seg: 'rgba(122,91,53,0.1)',
    segOn: '#FFFFFF',
    segText: '#8C7559',
    segTextOn: '#1D2333',
    board: '#C9AE86',
    boardLip: '#A88C63',
    slot: '#DCC6A3',
    hint: '#A08868',
    pill: '#C9A879',
    pillDark: '#A7845A',
  },
  dark: {
    bg: '#17130F',
    seg: 'rgba(255,228,180,0.08)',
    segOn: '#3B3127',
    segText: '#B39C7E',
    segTextOn: '#FFF4DC',
    board: '#4A3D2E',
    boardLip: '#2E261C',
    slot: '#5F4F3C',
    hint: '#A8916F',
    pill: '#8E7049',
    pillDark: '#6E5638',
  },
} as const;

function fontFor(value: number, cell: number) {
  const digits = String(value).length;
  return cell * (digits <= 2 ? 0.44 : digits === 3 ? 0.36 : digits === 4 ? 0.29 : 0.23);
}

const TileView = memo(function TileView({
  value,
  row,
  col,
  isNew,
  popKey,
  cell,
  gap,
  ghost,
}: {
  value: number;
  row: number;
  col: number;
  isNew: boolean;
  popKey: number;
  cell: number;
  gap: number;
  ghost: boolean;
}) {
  const x = gap + col * (cell + gap);
  const y = gap + row * (cell + gap);
  const pos = useRef(new Animated.ValueXY({ x, y })).current;
  const scale = useRef(new Animated.Value(isNew ? 0 : 1)).current;

  // Slide to the new cell.
  useEffect(() => {
    Animated.timing(pos, { toValue: { x, y }, duration: SLIDE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [x, y, pos]);

  // Spawned tiles pop in once the others have finished sliding.
  useEffect(() => {
    if (!isNew) return;
    Animated.sequence([
      Animated.delay(SLIDE_MS),
      Animated.spring(scale, { toValue: 1, speed: 24, bounciness: 9, useNativeDriver: true }),
    ]).start();
    // Mount-only: a tile is "new" exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Merged tiles pulse 1 → 1.15 → 1.
  useEffect(() => {
    if (!popKey) return;
    Animated.sequence([
      Animated.delay(SLIDE_MS * 0.7),
      Animated.timing(scale, { toValue: 1.15, duration: 80, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, speed: 26, bounciness: 8, useNativeDriver: true }),
    ]).start();
  }, [popKey, scale]);

  const [bg, fg] = tileColors(value);
  const lip = darken(bg, value <= 4 ? 0.12 : 0.2);
  const r = Math.max(8, cell * 0.16);
  const big = value >= 8;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.tile,
        {
          width: cell,
          height: cell,
          borderRadius: r,
          backgroundColor: lip,
          zIndex: ghost ? 1 : popKey ? 3 : 2,
          transform: [{ translateX: pos.x }, { translateY: pos.y }, { scale }],
        },
      ]}
    >
      <View style={[styles.tileFace, { height: cell - LIP, borderRadius: r, backgroundColor: bg }]}>
        <View style={[styles.tileShine, { height: cell * 0.12, borderRadius: cell * 0.06, top: cell * 0.07, left: r * 0.7, right: r * 0.7 }]} />
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={{
            color: fg,
            fontSize: fontFor(value, cell),
            fontWeight: '900',
            letterSpacing: -0.5,
            textShadowColor: big ? darken(bg, 0.3) : 'transparent',
            textShadowOffset: { width: 0, height: big ? 2 : 0 },
            textShadowRadius: 0.5,
          }}
        >
          {value}
        </Text>
      </View>
    </Animated.View>
  );
});

/** Score / best pill with a floating "+N" when points are gained. */
function StatPill({ label, value, bump, accent }: { label: string; value: string | number; bump?: { key: number; amount: number }; accent: string }) {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!bump?.key || !bump.amount) return;
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 650, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [bump?.key, bump?.amount, anim]);
  return (
    <View style={[styles.pill, { backgroundColor: accent, borderBottomColor: darken(accent, 0.2) }]}>
      <Text style={styles.pillLabel}>{label}</Text>
      <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.pillValue}>
        {value}
      </Text>
      {bump?.amount ? (
        <Animated.Text
          pointerEvents="none"
          style={[
            styles.bump,
            {
              opacity: anim.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
              transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [4, -26] }) }],
            },
          ]}
        >
          +{bump.amount}
        </Animated.Text>
      ) : null}
    </View>
  );
}

/* --------------------------------- screen ---------------------------------- */

type Play = {
  mode: Mode;
  game: GameState;
  /** Snapshot before the last move (single-step undo). */
  prev: GameState | null;
  /** Tiles absorbed by the last merge; rendered briefly so they visibly slide into their partner. */
  ghosts: Tile[];
  /** Increments on every move; drives merge pulses and score bumps. */
  turn: number;
  gained: number;
};

const winShown = (p: Play) => (p.mode === 'classic' ? p.game.won && !p.game.keepPlaying : p.game.won);
const loseShown = (p: Play) => p.game.over && !winShown(p) && !(p.mode === 'quick' && p.game.won);

export default function Game2048(_props: GameProps) {
  const progress = useProgress(ID);
  const ui = CHROME[useThemeMode()];
  const { width } = useWindowDimensions();
  const boardW = Math.min(width - 28, 440);
  const gap = Math.round(boardW * 0.028);
  const cell = (boardW - gap * 5) / 4;
  const toast = useToast();

  const [play, setPlay] = useState<Play>(() => {
    const mode = savedMode();
    return { mode, game: loadGame(mode), prev: null, ghosts: [], turn: 0, gained: 0 };
  });
  const playRef = useRef(play);
  playRef.current = play;
  const ghostTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartArmed = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipe = useRef({ fired: false });
  useEffect(
    () => () => {
      if (ghostTimer.current) clearTimeout(ghostTimer.current);
      if (restartArmed.current) clearTimeout(restartArmed.current);
    },
    [],
  );

  const commit = (next: Play) => {
    playRef.current = next;
    setPlay(next);
  };

  const { mode, game } = play;
  const goal = GOAL[mode];
  const classicBest = Math.max(progress.best, mode === 'classic' ? game.score : 0);
  const quickBest = (progress.extra?.quickBestMoves as number | undefined) ?? 0;

  /* ------------------------------ actions ------------------------------ */

  const doMove = (dir: Dir) => {
    const p = playRef.current;
    if (winShown(p) || loseShown(p) || (p.mode === 'quick' && p.game.won)) return;
    const res = step(p.game, dir, GOAL[p.mode], Math.random);
    if (!res.moved) {
      haptics.error();
      playSound('error', { volume: 0.25, throttleMs: 250 });
      return;
    }
    const next = res.state;
    const turn = p.turn + 1;
    commit({ mode: p.mode, game: next, prev: p.game, ghosts: res.consumed, turn, gained: res.gained });

    if (ghostTimer.current) clearTimeout(ghostTimer.current);
    if (res.consumed.length) {
      ghostTimer.current = setTimeout(() => {
        setPlay((s) => (s.turn === turn ? { ...s, ghosts: [] } : s));
      }, SLIDE_MS + 40);
    }

    // Feedback
    if (res.bestMerge >= 256) {
      haptics.heavy();
      playSound('coin', { volume: 0.7, throttleMs: 80 });
    } else if (res.bestMerge) {
      haptics.medium();
      playSound('pop', { volume: 0.45 + Math.min(0.4, Math.log2(res.bestMerge) * 0.04), throttleMs: 60 });
    } else {
      haptics.light();
      playSound('whoosh', { volume: 0.18, throttleMs: 90 });
    }
    if (!res.justWon && res.bestMerge >= 128 && res.bestMerge > maxTile(p.game)) {
      toast.show(`${res.bestMerge}! ${res.bestMerge >= 1024 ? '🚀' : '🔥'}`, darken(tileColors(res.bestMerge)[0], 0.1), 800);
    }

    // Persistence
    saveGame(p.mode, next);
    if (p.mode === 'classic' && next.score > getProgress(ID).best) recordScore(ID, next.score);
    if (res.justWon) {
      if (p.mode === 'classic') recordWin(ID, { score: next.score });
      else {
        recordWin(ID);
        updateProgress(ID, (pr) => {
          const prevBest = (pr.extra?.quickBestMoves as number | undefined) ?? 0;
          return { extra: { ...pr.extra, quickBestMoves: prevBest ? Math.min(prevBest, next.moves) : next.moves } };
        });
        recordPlay(ID);
      }
    }
    if (next.over) recordPlay(ID);
  };
  const moveRef = useRef(doMove);
  moveRef.current = doMove;

  const startNew = (m: Mode = playRef.current.mode) => {
    if (ghostTimer.current) clearTimeout(ghostTimer.current);
    const g = newGame(Math.random);
    commit({ mode: m, game: g, prev: null, ghosts: [], turn: playRef.current.turn + 1, gained: 0 });
    saveGame(m, g);
    playSound('whoosh', { volume: 0.5 });
  };

  const onNewPress = () => {
    const p = playRef.current;
    if (p.game.moves > 0 && !p.game.over && !restartArmed.current) {
      // Ask for a second tap so a stray press doesn't wipe a long game.
      restartArmed.current = setTimeout(() => {
        restartArmed.current = null;
      }, 2500);
      haptics.warning();
      toast.show('Tap again to start over', '#5B6478', 1400);
      return;
    }
    if (restartArmed.current) clearTimeout(restartArmed.current);
    restartArmed.current = null;
    startNew();
  };

  const undo = () => {
    const p = playRef.current;
    if (!p.prev) return;
    if (ghostTimer.current) clearTimeout(ghostTimer.current);
    const g = calm(p.prev);
    commit({ ...p, game: g, prev: null, ghosts: [], turn: p.turn + 1, gained: 0 });
    saveGame(p.mode, g);
    haptics.soft();
    playSound('select', { volume: 0.6 });
  };

  const keepPlaying = () => {
    const p = playRef.current;
    const g = { ...p.game, keepPlaying: true };
    commit({ ...p, game: g });
    saveGame(p.mode, g);
  };

  const switchMode = (m: Mode) => {
    const p = playRef.current;
    if (p.mode === m) return;
    if (ghostTimer.current) clearTimeout(ghostTimer.current);
    haptics.select();
    playSound('select', { volume: 0.6 });
    const g = loadGame(m);
    commit({ mode: m, game: g, prev: null, ghosts: [], turn: p.turn + 1, gained: 0 });
    saveGame(m, g);
  };

  /* ------------------------------ input ------------------------------ */

  const responder = useMemo(() => {
    const s = swipe.current;
    const fire = (dx: number, dy: number) => {
      if (s.fired || Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
      s.fired = true;
      moveRef.current(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        s.fired = false;
      },
      onPanResponderMove: (_, g) => fire(g.dx, g.dy),
      onPanResponderRelease: (_, g) => fire(g.dx, g.dy),
    });
  }, []);

  // Arrow keys / WASD on web.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    type KeyEv = { key: string; preventDefault: () => void };
    const target = globalThis as unknown as {
      addEventListener?: (t: string, f: (e: KeyEv) => void) => void;
      removeEventListener?: (t: string, f: (e: KeyEv) => void) => void;
    };
    const keys: Record<string, Dir> = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
      w: 'up',
      s: 'down',
      a: 'left',
      d: 'right',
    };
    const onKey = (e: KeyEv) => {
      const dir = keys[e.key];
      if (!dir) return;
      e.preventDefault();
      moveRef.current(dir);
    };
    target.addEventListener?.('keydown', onKey);
    return () => target.removeEventListener?.('keydown', onKey);
  }, []);

  /* ------------------------------ render ------------------------------ */

  const showWin = winShown(play);
  const showLose = loseShown(play);
  const top = maxTile(game);
  const newRecordQuick = mode === 'quick' && game.won && quickBest === game.moves;

  return (
    <GameScreen
      bg={ui.bg}
      header={
        <GameHeader
          title="2048"
          subtitle={mode === 'classic' ? 'Join the tiles, reach 2048' : 'Reach 512 in the fewest moves'}
          help={HELP.g2048}
        />
      }
    >
      {/* Swipes on the board must not trigger the iOS back gesture. */}
      <Stack.Screen options={{ gestureEnabled: false }} />

      <View style={[styles.segment, { backgroundColor: ui.seg }]}>
        {(['classic', 'quick'] as Mode[]).map((m) => (
          <Pressable
            key={m}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === m }}
            onPress={() => switchMode(m)}
            style={[styles.segBtn, mode === m && [styles.segBtnOn, { backgroundColor: ui.segOn }]]}
          >
            <Text style={[styles.segText, { color: mode === m ? ui.segTextOn : ui.segText }]}>{m === 'classic' ? '🧩 Classic' : '⚡ Quick 512'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={[styles.statsRow, { width: boardW }]}>
        <View style={[styles.goalChip, { backgroundColor: tileColors(goal)[0], borderBottomColor: darken(tileColors(goal)[0], 0.2) }]}>
          <Text allowFontScaling={false} style={styles.goalText}>
            {goal}
          </Text>
          <Text style={styles.goalSub}>GOAL</Text>
        </View>
        <StatPill label="SCORE" value={game.score} bump={{ key: play.turn, amount: play.gained }} accent={ui.pill} />
        {mode === 'classic' ? (
          <StatPill label="BEST" value={classicBest} accent={ui.pillDark} />
        ) : (
          <>
            <StatPill label="MOVES" value={game.moves} accent={ui.pill} />
            <StatPill label="BEST" value={quickBest || '—'} accent={ui.pillDark} />
          </>
        )}
      </View>

      <View style={styles.boardWrap}>
        <View
          {...responder.panHandlers}
          accessibilityLabel="2048 board. Swipe to move tiles."
          style={[
            styles.board,
            { width: boardW, height: boardW + 6, borderRadius: Math.max(14, gap * 1.6), backgroundColor: ui.board, borderBottomColor: ui.boardLip },
          ]}
        >
          {Array.from({ length: 16 }, (_, i) => (
            <View
              key={i}
              pointerEvents="none"
              style={[
                styles.slot,
                {
                  backgroundColor: ui.slot,
                  width: cell,
                  height: cell,
                  borderRadius: Math.max(8, cell * 0.16),
                  left: gap + (i % 4) * (cell + gap),
                  top: gap + Math.floor(i / 4) * (cell + gap),
                },
              ]}
            />
          ))}
          {/* One keyed list: a tile absorbed by a merge stays mounted as a "ghost" and slides into its partner. */}
          {[...play.ghosts.map((t) => ({ t, ghost: true })), ...game.tiles.map((t) => ({ t, ghost: false }))].map(({ t, ghost }) => (
            <TileView
              key={t.id}
              value={t.value}
              row={t.row}
              col={t.col}
              isNew={!ghost && !!t.isNew}
              popKey={!ghost && t.merged ? play.turn : 0}
              cell={cell}
              gap={gap}
              ghost={ghost}
            />
          ))}
        </View>
      </View>

      <Text style={[styles.hint, { color: ui.hint }]}>
        {mode === 'quick' ? `Best tile ${top} · swipe to slide` : game.keepPlaying ? `Endless mode · best tile ${top}` : 'Swipe anywhere on the board'}
      </Text>

      <View style={{ flex: 1 }} />

      <View style={[styles.actions, { width: boardW }]}>
        <ChunkyButton label="Undo" icon="↩️" color={colors.blue} disabled={!play.prev || showWin || (mode === 'quick' && game.won)} onPress={undo} sound="none" style={{ flex: 1 }} />
        <ChunkyButton label="New game" icon="✨" color={colors.orange} onPress={onNewPress} style={{ flex: 1 }} />
      </View>

      {toast.node}

      <ResultOverlay
        visible={showWin}
        kind="win"
        title={mode === 'classic' ? 'You made 2048!' : `512 in ${game.moves} moves!`}
        message={
          mode === 'classic'
            ? 'Legendary. Keep sliding for a monster score, or start fresh.'
            : newRecordQuick
              ? 'New personal record! ⚡'
              : `Your record is ${quickBest} moves. Can you beat it?`
        }
        stats={
          mode === 'classic'
            ? [
                { label: 'Score', value: game.score },
                { label: 'Moves', value: game.moves },
              ]
            : [
                { label: 'Moves', value: game.moves },
                { label: 'Record', value: quickBest || game.moves },
                { label: 'Score', value: game.score },
              ]
        }
        primary={mode === 'classic' ? { label: 'Keep playing', onPress: keepPlaying } : { label: 'Play again', onPress: () => startNew('quick') }}
        secondary={mode === 'classic' ? { label: 'New game', onPress: () => startNew('classic') } : { label: 'Classic mode', onPress: () => switchMode('classic') }}
      />

      <ResultOverlay
        visible={showLose}
        kind="lose"
        title="No moves left"
        message={mode === 'classic' && game.score >= progress.best && game.score > 0 ? 'But that is a new best score! 🎉' : 'The board is jammed. Shake it off!'}
        stats={[
          { label: 'Score', value: game.score },
          { label: 'Best tile', value: top },
          mode === 'classic' ? { label: 'Best', value: classicBest } : { label: 'Moves', value: game.moves },
        ]}
        primary={{ label: 'Try again', onPress: () => startNew() }}
        secondary={play.prev ? { label: 'Undo last move', onPress: undo } : undefined}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    marginHorizontal: 14,
    marginBottom: 10,
    borderRadius: radius.pill,
    padding: 4,
  },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center' },
  segBtnOn: {
    shadowColor: '#7A5B35',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segText: { fontWeight: '800', fontSize: 13 },
  statsRow: { flexDirection: 'row', alignSelf: 'center', gap: 8, marginBottom: 12, alignItems: 'stretch' },
  goalChip: {
    width: 64,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderBottomWidth: 4,
  },
  goalText: { color: '#fff', fontWeight: '900', fontSize: 20, letterSpacing: -0.5 },
  goalSub: { color: 'rgba(255,255,255,0.85)', fontWeight: '900', fontSize: 9, letterSpacing: 0.8 },
  pill: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 4,
  },
  pillLabel: { color: 'rgba(255,255,255,0.85)', fontWeight: '900', fontSize: 10, letterSpacing: 0.8 },
  pillValue: { color: '#fff', fontWeight: '900', fontSize: 20 },
  bump: { position: 'absolute', top: 4, right: 8, color: '#fff', fontWeight: '900', fontSize: 14 },
  boardWrap: { alignItems: 'center' },
  board: { borderBottomWidth: 6 },
  slot: { position: 'absolute' },
  tile: { position: 'absolute', left: 0, top: 0 },
  tileFace: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileShine: { position: 'absolute', backgroundColor: '#FFFFFF', opacity: 0.28 },
  hint: { textAlign: 'center', fontWeight: '800', fontSize: 13, marginTop: 12 },
  actions: { flexDirection: 'row', gap: 10, alignSelf: 'center' },
});
