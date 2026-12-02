import { Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { GameHeader, GameScreen, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { playSound } from '@/design/sound';
import { colors, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import { cellsBetween, generateGrid, snapLine, THEMES, type Cell } from './generator';

const ID = 'wordsearch';
const LEVELS = THEMES.length;
const HIGHLIGHTS = ['#FFC800', '#58CC02', '#1CB0F6', '#FF6FAE', '#CE82FF', '#FF9600', '#2BD4C3', '#FF4B4B'];

type Found = { word: string; a: Cell; b: Cell; color: string };

function WordChip({ word, found, color }: { word: string; found: boolean; color?: string }) {
  const pop = useRef(new Animated.Value(found ? 1 : 0)).current;
  useEffect(() => {
    if (found) Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 16 }).start();
    else pop.setValue(0);
  }, [found, pop]);
  return (
    <Animated.View
      style={[
        styles.chip,
        { backgroundColor: colors.card, borderColor: colors.line },
        found && { backgroundColor: color, borderColor: color },
        { transform: [{ scale: pop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.15, 1] }) }] },
      ]}
    >
      <Text style={[styles.chipText, { color: colors.ink }, found && { color: '#fff', textDecorationLine: 'line-through' }]}>{word}</Text>
    </Animated.View>
  );
}

export default function WordSearchGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  const screenBg = useThemeMode() === 'dark' ? '#0C1828' : '#EEF8FF';
  const { width } = useWindowDimensions();
  const [level, setLevel] = useState(() => Math.min(initialLevel ?? progress.level, LEVELS - 1));
  const grid = useMemo(() => generateGrid(level), [level]);
  const theme = THEMES[level % THEMES.length];
  const [found, setFound] = useState<Found[]>([]);
  const [drag, setDrag] = useState<{ a: Cell; b: Cell } | null>(null);
  const toast = useToast();

  const goLevel = (lv: number) => {
    setLevel(lv);
    setFound([]);
    setDrag(null);
  };

  const boardW = Math.min(width, 520) - 28;
  const cell = boardW / grid.size;

  // Keep mutable refs for the responder (created once).
  const st = useRef({ grid, cell, found, start: null as Cell | null, startXY: { x: 0, y: 0 }, last: '' });
  st.current.grid = grid;
  st.current.cell = cell;
  st.current.found = found;

  const toCell = (x: number, y: number): Cell => {
    const { cell: cs, grid: g } = st.current;
    return {
      r: Math.max(0, Math.min(g.size - 1, Math.floor(y / cs))),
      c: Math.max(0, Math.min(g.size - 1, Math.floor(x / cs))),
    };
  };

  const finish = (a: Cell, b: Cell) => {
    const { grid: g, found: f } = st.current;
    const word = cellsBetween(a, b)
      .map(({ r, c }) => g.letters[r][c])
      .join('');
    const rev = word.split('').reverse().join('');
    const hit = g.placements.find((p) => (p.word === word || p.word === rev) && !f.some((x) => x.word === p.word));
    if (hit && word.length > 1) {
      const next = [...f, { word: hit.word, a, b, color: HIGHLIGHTS[f.length % HIGHLIGHTS.length] }];
      setFound(next);
      haptics.success();
      playSound('success');
      if (next.length === g.placements.length) {
        recordWin(ID, { unlockLevel: level + 1, score: level + 1 });
        recordLevelStars(ID, level, 3);
      } else toast.show(`${hit.word}!`, colors.green, 700);
    } else if (word.length > 2) {
      haptics.light();
    }
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const { locationX: x, locationY: y } = e.nativeEvent;
          const c = toCell(x, y);
          st.current.start = c;
          st.current.startXY = { x, y };
          st.current.last = `${c.r},${c.c}`;
          haptics.select();
          setDrag({ a: c, b: c });
        },
        onPanResponderMove: (_, gs) => {
          const s = st.current.start;
          if (!s) return;
          const raw = toCell(st.current.startXY.x + gs.dx, st.current.startXY.y + gs.dy);
          const b = snapLine(s, raw, st.current.grid.size);
          const key = `${b.r},${b.c}`;
          if (key !== st.current.last) {
            st.current.last = key;
            haptics.select();
          }
          setDrag({ a: s, b });
        },
        onPanResponderRelease: (_, gs) => {
          const s = st.current.start;
          if (s) {
            const raw = toCell(st.current.startXY.x + gs.dx, st.current.startXY.y + gs.dy);
            finish(s, snapLine(s, raw, st.current.grid.size));
          }
          st.current.start = null;
          setDrag(null);
        },
        onPanResponderTerminate: () => {
          st.current.start = null;
          setDrag(null);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [level],
  );

  const dragCells = drag ? cellsBetween(drag.a, drag.b) : [];
  const dragSet = new Set(dragCells.map(({ r, c }) => `${r},${c}`));
  const center = (v: number) => v * cell + cell / 2;
  const done = found.length === grid.placements.length;

  return (
    <GameScreen bg={screenBg} header={<GameHeader title="Word Search" subtitle={`Level ${level + 1} of ${LEVELS}`} help={HELP.wordsearch} />}>
      {/* Disable the edge-swipe back gesture so diagonal drags near the edge don't leave the game. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ alignItems: 'center', paddingHorizontal: 14 }}>
        <View style={[styles.themeCard, { width: boardW + 12, backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={{ fontSize: 26 }}>{theme.emoji}</Text>
          <View style={{ marginLeft: 10 }}>
            <Text style={styles.themeLabel}>THEME</Text>
            <Text style={[styles.themeName, { color: colors.ink }]}>{theme.name}</Text>
          </View>
          <View style={{ flex: 1 }} />
          <Text style={styles.count}>
            {found.length}/{grid.placements.length}
          </Text>
        </View>

        <View style={[styles.board, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <View style={{ width: boardW, height: boardW }} {...responder.panHandlers}>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={boardW} height={boardW}>
                {found.map((f) => (
                  <Line
                    key={f.word}
                    x1={center(f.a.c)}
                    y1={center(f.a.r)}
                    x2={center(f.b.c)}
                    y2={center(f.b.r)}
                    stroke={f.color}
                    strokeOpacity={0.55}
                    strokeWidth={cell * 0.78}
                    strokeLinecap="round"
                  />
                ))}
                {drag ? (
                  <Line
                    x1={center(drag.a.c)}
                    y1={center(drag.a.r)}
                    x2={center(drag.b.c)}
                    y2={center(drag.b.r)}
                    stroke={colors.blue}
                    strokeOpacity={0.45}
                    strokeWidth={cell * 0.82}
                    strokeLinecap="round"
                  />
                ) : null}
              </Svg>
              {grid.letters.map((row, r) => (
                <View key={r} style={{ flexDirection: 'row', position: 'absolute', top: r * cell, left: 0 }}>
                  {row.map((ch, c) => (
                    <View
                      key={c}
                      accessible
                      accessibilityLabel={`${ch}, row ${r + 1}, column ${c + 1}`}
                      style={{ width: cell, height: cell, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text
                        style={{
                          fontSize: cell * 0.5,
                          fontWeight: '900',
                          color: dragSet.has(`${r},${c}`) ? '#fff' : colors.ink,
                        }}
                      >
                        {ch}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </View>
        </View>

        <View style={styles.wordList}>
          {theme.words.map((w) => {
            const f = found.find((x) => x.word === w);
            return <WordChip key={w} word={w} found={!!f} color={f?.color} />;
          })}
        </View>
        {dragCells.length > 1 ? (
          <Text style={styles.preview}>{dragCells.map(({ r, c }) => grid.letters[r][c]).join('')}</Text>
        ) : (
          <Text style={[styles.preview, { color: colors.muted, fontSize: 13 }]}>Drag across letters — any direction</Text>
        )}
      </View>

      {toast.node}

      <ResultOverlay
        visible={done}
        kind="win"
        title="Puzzle complete!"
        message={`You found all ${grid.placements.length} ${theme.name.toLowerCase()} words.`}
        stats={[
          { label: 'Words', value: grid.placements.length },
          { label: 'Level', value: `${level + 1}/${LEVELS}` },
        ]}
        primary={
          level < LEVELS - 1
            ? { label: 'Next level', onPress: () => goLevel(level + 1) }
            : { label: 'Play again', onPress: () => setFound([]) }
        }
        secondary={{ label: 'Replay this one', onPress: () => setFound([]) }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  themeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    padding: 12,
    marginTop: 10,
    borderWidth: 2,
  },
  themeLabel: { fontSize: 10, fontWeight: '900', color: colors.blue, letterSpacing: 1 },
  themeName: { fontSize: 18, fontWeight: '900' },
  count: { fontSize: 18, fontWeight: '900', color: colors.blue },
  board: {
    marginTop: 12,
    borderRadius: radius.lg,
    padding: 4,
    borderWidth: 2,
    borderBottomWidth: 5,
  },
  wordList: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginTop: 14 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, borderWidth: 2 },
  chipText: { fontWeight: '900', fontSize: 12, letterSpacing: 0.5 },
  preview: { marginTop: 10, fontWeight: '900', fontSize: 18, color: colors.blue, letterSpacing: 2 },
});
