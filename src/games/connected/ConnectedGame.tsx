import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ChunkyButton, GameHeader, GameScreen, LevelDots, PressableScale, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { playSound } from '@/design/sound';
import { shuffle } from '@/design/useGameLoop';
import { colors, radius } from '@/design/theme';
import { recordWin, useProgress } from '@/storage/store';
import { PUZZLES, TIER_COLORS, type Group } from './puzzles';

const ID = 'connected';
const MAX_MISTAKES = 4;

function SolvedBanner({ group }: { group: Group }) {
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 12 }).start();
  }, [pop]);
  return (
    <Animated.View
      style={[
        styles.banner,
        { backgroundColor: TIER_COLORS[group.tier], opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] },
      ]}
    >
      <Text style={styles.bannerTitle}>{group.title.toUpperCase()}</Text>
      <Text style={styles.bannerWords}>{group.words.join(', ')}</Text>
    </Animated.View>
  );
}

export default function ConnectedGame() {
  const progress = useProgress(ID);
  const { width } = useWindowDimensions();
  const [level, setLevel] = useState(() => Math.min(progress.level, PUZZLES.length - 1));
  const puzzle = PUZZLES[level];

  const [order, setOrder] = useState<string[]>(() => shuffle(PUZZLES[level].groups.flatMap((g) => g.words)));
  const [selected, setSelected] = useState<string[]>([]);
  const [solved, setSolved] = useState<Group[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [status, setStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const shake = useRef(new Animated.Value(0)).current;
  const toast = useToast();

  const reset = (lv: number) => {
    const p = PUZZLES[lv];
    setOrder(shuffle(p.groups.flatMap((g) => g.words)));
    setSelected([]);
    setSolved([]);
    setMistakes(0);
    setGuesses([]);
    setStatus('playing');
  };
  const goLevel = (lv: number) => {
    setLevel(lv);
    reset(lv);
  };

  const remaining = useMemo(() => order.filter((w) => !solved.some((g) => g.words.includes(w))), [order, solved]);

  const toggle = (w: string) => {
    if (status !== 'playing') return;
    if (selected.includes(w)) {
      setSelected(selected.filter((x) => x !== w));
      haptics.select();
    } else if (selected.length < 4) {
      setSelected([...selected, w]);
      haptics.select();
      playSound('select');
    }
  };

  const submit = () => {
    if (selected.length !== 4 || status !== 'playing') return;
    const key = [...selected].sort().join('|');
    if (guesses.includes(key)) {
      toast.show('Already guessed!', colors.inkSoft);
      haptics.warning();
      return;
    }
    setGuesses([...guesses, key]);
    const match = puzzle.groups.find((g) => g.words.every((w) => selected.includes(w)));
    if (match) {
      haptics.success();
      playSound('success');
      const nextSolved = [...solved, match];
      setSolved(nextSolved);
      setSelected([]);
      if (nextSolved.length === 4) {
        setStatus('won');
        recordWin(ID, { unlockLevel: Math.min(level + 1, PUZZLES.length - 1), score: level + 1 });
      }
      return;
    }
    // Wrong guess
    const oneAway = puzzle.groups.some((g) => g.words.filter((w) => selected.includes(w)).length === 3);
    haptics.error();
    playSound('error');
    Animated.sequence(
      [10, -10, 8, -8, 4, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 50, useNativeDriver: true })),
    ).start();
    if (oneAway) toast.show('One away…', colors.ink);
    const m = mistakes + 1;
    setMistakes(m);
    if (m >= MAX_MISTAKES) {
      // Reveal everything that's left, in tier order.
      setTimeout(() => {
        setSolved((s) => [...s, ...puzzle.groups.filter((g) => !s.includes(g))]);
        setSelected([]);
        setStatus('lost');
      }, 600);
    }
  };

  const gap = 8;
  const tileW = (Math.min(width, 520) - 28 - gap * 3) / 4;

  return (
    <GameScreen
      bg="#FBF8FF"
      header={<GameHeader title="Connected" subtitle={`Puzzle ${level + 1} of ${PUZZLES.length}`} />}
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 12, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
        <LevelDots
          count={PUZZLES.length}
          current={level}
          unlocked={progress.level}
          onPick={goLevel}
          accent={colors.purple}
        />
        <Text style={styles.prompt}>Create four groups of four!</Text>

        <View style={{ gap }}>
          {solved.map((g) => (
            <SolvedBanner key={g.title} group={g} />
          ))}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, marginTop: solved.length ? gap : 0 }}>
          {remaining.map((w) => {
            const isSel = selected.includes(w);
            return (
              <Animated.View key={w} style={{ transform: [{ translateX: isSel ? shake : 0 }] }}>
                <PressableScale
                  onPress={() => toggle(w)}
                  haptic="none"
                  scaleTo={0.92}
                  accessibilityLabel={`${w}${isSel ? ', selected' : ''}`}
                  style={[styles.tile, { width: tileW, height: tileW * 0.82 }, isSel && styles.tileSel]}
                >
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.5}
                    style={[styles.tileText, isSel && { color: '#fff' }]}
                  >
                    {w}
                  </Text>
                </PressableScale>
              </Animated.View>
            );
          })}
        </View>

        <View style={styles.lives}>
          <Text style={styles.livesText}>Mistakes remaining:</Text>
          {Array.from({ length: MAX_MISTAKES }, (_, i) => (
            <View key={i} style={[styles.life, i >= MAX_MISTAKES - mistakes && { backgroundColor: colors.line, transform: [{ scale: 0.7 }] }]} />
          ))}
        </View>
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
        <ChunkyButton
          label="Shuffle"
          color={colors.card}
          textColor={colors.ink}
          onPress={() => setOrder((o) => shuffle(o))}
          style={{ flex: 1 }}
        />
        <ChunkyButton
          label="Deselect"
          color={colors.card}
          textColor={colors.ink}
          disabled={!selected.length}
          onPress={() => setSelected([])}
          style={{ flex: 1 }}
        />
        <ChunkyButton label="Submit" color={colors.ink} disabled={selected.length !== 4} onPress={submit} style={{ flex: 1.2 }} sound="none" />
      </View>

      {toast.node}

      <ResultOverlay
        visible={status !== 'playing'}
        kind={status === 'won' ? 'win' : 'lose'}
        title={status === 'won' ? (mistakes === 0 ? 'Perfect!' : 'Solved!') : 'Next time!'}
        message={status === 'won' ? 'You found every connection.' : 'All groups have been revealed.'}
        stats={[
          { label: 'Mistakes', value: mistakes },
          { label: 'Puzzle', value: `${level + 1}/${PUZZLES.length}` },
        ]}
        primary={
          status === 'won' && level < PUZZLES.length - 1
            ? { label: 'Next puzzle', onPress: () => goLevel(level + 1) }
            : { label: 'Try again', onPress: () => reset(level), color: status === 'won' ? colors.green : colors.blue }
        }
        secondary={status === 'lost' && progress.level > level ? { label: 'Skip to next', onPress: () => goLevel(level + 1) } : undefined}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  prompt: { textAlign: 'center', fontWeight: '700', color: colors.inkSoft, marginVertical: 12 },
  banner: { borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 10, alignItems: 'center', minHeight: 66, justifyContent: 'center' },
  bannerTitle: { fontWeight: '900', fontSize: 15, color: colors.ink, letterSpacing: 0.5 },
  bannerWords: { fontWeight: '600', fontSize: 13, color: colors.ink, marginTop: 2, textAlign: 'center' },
  tile: {
    backgroundColor: '#EFEFE6',
    borderRadius: radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderBottomWidth: 3,
    borderBottomColor: '#D8D8CC',
  },
  tileSel: { backgroundColor: '#5A594E', borderBottomColor: '#3E3D35' },
  tileText: { fontWeight: '900', fontSize: 14, color: colors.ink },
  lives: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 18 },
  livesText: { fontWeight: '700', color: colors.inkSoft, marginRight: 4 },
  life: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#5A594E' },
});
