import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChunkyButton, GameHeader, GameScreen, IconPill, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { playSound } from '@/design/sound';
import { colors, radius } from '@/design/theme';
import { HELP } from '@/games/help';
import { recordWin, updateProgress, useProgress, useThemeMode } from '@/storage/store';
import { aiPickSelection, aiShouldBank, describeSelection, maxScore, scoreSelection, STRAIGHTS } from './scoring';

const ID = 'farkle';
const TARGET = 4000;
const SOLO_TURNS = 10;

type Who = 'you' | 'rival';
type Mode = 'rival' | 'solo';
type Die = { id: number; value: number; kept: boolean; selected: boolean; rot: number };
type Phase = 'ready' | 'rolling' | 'choosing' | 'farkle' | 'over';
type Game = {
  mode: Mode;
  scores: Record<Who, number>;
  turn: Who;
  pot: number;
  dice: Die[];
  phase: Phase;
  turnNo: number;
  lastEvent?: string;
};

const d6 = () => 1 + Math.floor(Math.random() * 6);
const freshDice = (): Die[] => Array.from({ length: 6 }, (_, id) => ({ id, value: d6(), kept: false, selected: false, rot: 0 }));
const newGame = (mode: Mode): Game => ({
  mode,
  scores: { you: 0, rival: 0 },
  turn: 'you',
  pot: 0,
  dice: freshDice(),
  phase: 'ready',
  turnNo: 0,
});

const live = (g: Game) => g.dice.filter((d) => !d.kept);
const selected = (g: Game) => g.dice.filter((d) => d.selected);
const selScore = (g: Game) => scoreSelection(selected(g).map((d) => d.value));

/* --------------------------- pure state transitions --------------------------- */

function finishRoll(g: Game): Game {
  const dice = g.dice.map((d) =>
    d.kept ? d : { ...d, value: d6(), selected: false, rot: Math.round(Math.random() * 24 - 12) },
  );
  const values = dice.filter((d) => !d.kept).map((d) => d.value);
  return { ...g, dice, phase: maxScore(values) === 0 ? 'farkle' : 'choosing' };
}

function commitSelection(g: Game): Game {
  const add = selScore(g);
  let dice = g.dice.map((d) => (d.selected ? { ...d, kept: true, selected: false } : d));
  const hot = dice.every((d) => d.kept);
  if (hot) dice = dice.map((d) => ({ ...d, kept: false }));
  return { ...g, pot: g.pot + add, dice, lastEvent: hot ? 'hot' : undefined };
}

function endTurn(g: Game, bankedPoints: number): Game {
  const scores = { ...g.scores, [g.turn]: g.scores[g.turn] + bankedPoints };
  const turnNo = g.turn === 'you' ? g.turnNo + 1 : g.turnNo;
  const base = { ...g, scores, pot: 0, dice: freshDice().map((d) => ({ ...d, value: g.dice[d.id].value })), turnNo };
  if (scores[g.turn] >= TARGET) return { ...base, phase: 'over' };
  if (g.mode === 'solo' && turnNo >= SOLO_TURNS) return { ...base, phase: 'over' };
  return { ...base, turn: g.mode === 'rival' ? (g.turn === 'you' ? 'rival' : 'you') : 'you', phase: 'ready' };
}

/* -------------------------------- UI pieces -------------------------------- */

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DieFace({ value, size, red }: { value: number; size: number; red?: boolean }) {
  const pip = size * 0.18;
  return (
    <View style={{ width: size, height: size, padding: size * 0.12, flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: 9 }, (_, i) => (
        <View key={i} style={{ width: (size * 0.76) / 3, height: (size * 0.76) / 3, alignItems: 'center', justifyContent: 'center' }}>
          {PIPS[value].includes(i) ? (
            <View style={{ width: pip, height: pip, borderRadius: pip / 2, backgroundColor: red && value === 1 ? '#B3261E' : '#2A1A10' }} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function TrayDie({
  die,
  rolling,
  spinValue,
  onPress,
  disabled,
  size,
}: {
  die: Die;
  rolling: boolean;
  spinValue: number;
  onPress: () => void;
  disabled: boolean;
  size: number;
}) {
  const lift = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(lift, { toValue: die.selected ? 1 : 0, useNativeDriver: true, speed: 30, bounciness: 12 }).start();
  }, [die.selected, lift]);

  useEffect(() => {
    if (!rolling) {
      shake.stopAnimation();
      Animated.spring(shake, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 14 }).start();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shake, { toValue: 1, duration: 70, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -1, duration: 70, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [rolling, shake]);

  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityLabel={`Die showing ${die.value}${die.selected ? ', selected' : ''}`}>
      <Animated.View
        style={[
          styles.die,
          { width: size, height: size },
          die.selected && styles.dieSelected,
          {
            transform: [
              { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) },
              { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
              { rotate: shake.interpolate({ inputRange: [-1, 1], outputRange: [`${die.rot - 25}deg`, `${die.rot + 25}deg`] }) },
            ],
          },
        ]}
      >
        <DieFace value={rolling ? spinValue : die.value} size={size - 6} red />
      </Animated.View>
    </Pressable>
  );
}

function PlayerPanel({ label, emoji, score, active, sub }: { label: string; emoji: string; score: number; active: boolean; sub?: string }) {
  const pct = Math.min(1, score / TARGET);
  return (
    <View style={[styles.panel, active && styles.panelActive]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontSize: 22 }}>{emoji}</Text>
        <View style={{ marginLeft: 8, flex: 1 }}>
          <Text style={styles.panelLabel}>{label}</Text>
          <Text style={styles.panelScore}>{score}</Text>
        </View>
        {active ? <View style={styles.turnDot} /> : null}
      </View>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${pct * 100}%` }]} />
      </View>
      {sub ? <Text style={styles.panelSub}>{sub}</Text> : null}
    </View>
  );
}

/* --------------------------------- screen --------------------------------- */

export default function FarkleGame() {
  const progress = useProgress(ID);
  useThemeMode(); // re-render on theme switch (rules sheet reads neutral tokens)
  const [g, setG] = useState<Game>(() => newGame('rival'));
  const [spin, setSpin] = useState(1);
  const [showRules, setShowRules] = useState(false);
  const [paused, setPaused] = useState(false);
  const toast = useToast();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const isYou = g.turn === 'you';
  const sel = selScore(g);
  const selDice = selected(g);
  const validSel = selDice.length > 0 && sel > 0;

  // Dice "tumble" faces while rolling.
  useEffect(() => {
    if (g.phase !== 'rolling') return;
    const t = setInterval(() => setSpin(d6()), 70);
    return () => clearInterval(t);
  }, [g.phase]);

  const roll = () => {
    setG((s) => ({ ...s, phase: 'rolling' }));
    playSound('roll');
    haptics.medium();
    later(() => {
      setG(finishRoll);
      haptics.rigid();
    }, 650);
  };

  const rollAgain = () => {
    if (!validSel) return;
    const willBeHot = g.dice.every((d) => d.kept || d.selected);
    setG(commitSelection);
    if (willBeHot) {
      toast.show('🔥 HOT DICE! Roll all 6', colors.orange);
      haptics.success();
    }
    roll();
  };

  const bank = () => {
    if (!validSel) return;
    const pts = g.pot + sel;
    playSound('coin');
    haptics.success();
    toast.show(`+${pts} banked`, colors.green, 900);
    setG((s) => endTurn(s, s.pot + selScore(s)));
  };

  const toggleDie = (id: number) => {
    if (!isYou || g.phase !== 'choosing') return;
    haptics.select();
    playSound('select');
    setG((s) => ({ ...s, dice: s.dice.map((d) => (d.id === id && !d.kept ? { ...d, selected: !d.selected } : d)) }));
  };

  // Farkle → lose the pot, pass the turn.
  useEffect(() => {
    if (g.phase !== 'farkle') return;
    haptics.error();
    playSound('error');
    toast.show(g.turn === 'you' ? '💀 FARKLE! Pot lost' : '💀 Rival farkled!', colors.red, 1300);
    const t = setTimeout(() => setG((s) => endTurn(s, 0)), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.phase]);

  // Tavern rival AI (holds still while the rules sheet is open).
  useEffect(() => {
    if (g.mode !== 'rival' || g.turn !== 'rival' || paused || showRules) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    if (g.phase === 'ready') t = setTimeout(roll, 900);
    else if (g.phase === 'choosing') {
      if (!g.dice.some((d) => d.selected)) {
        t = setTimeout(() => {
          const liveDice = live(g);
          const pick = aiPickSelection(liveDice.map((d) => d.value)).map((i) => liveDice[i].id);
          haptics.select();
          setG((s) => ({ ...s, dice: s.dice.map((d) => (pick.includes(d.id) ? { ...d, selected: true } : d)) }));
        }, 850);
      } else {
        t = setTimeout(() => {
          const left = live(g).length - selected(g).length;
          if (aiShouldBank(g.pot + selScore(g), left === 0 ? 6 : left, g.scores.rival, g.scores.you, TARGET)) {
            playSound('coin');
            toast.show(`Rival banks ${g.pot + selScore(g)}`, colors.purpleDark, 900);
            setG((s) => endTurn(s, s.pot + selScore(s)));
          } else {
            if (left === 0) toast.show('Rival: 🔥 hot dice!', colors.orange);
            setG(commitSelection);
            roll();
          }
        }, 1000);
      }
    }
    return () => {
      if (t) clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.turn, g.phase, g.dice, g.mode, paused, showRules]);

  // Persist results once per finished game.
  const recorded = useRef(false);
  useEffect(() => {
    if (g.phase !== 'over') {
      recorded.current = false;
      return;
    }
    if (recorded.current) return;
    recorded.current = true;
    if (g.mode === 'rival' && g.scores.you >= TARGET) recordWin(ID);
    if (g.mode === 'solo') {
      const prev = (progress.extra?.soloBest as number) ?? 0;
      if (g.scores.you > prev) updateProgress(ID, (p) => ({ extra: { ...p.extra, soloBest: g.scores.you } }));
    }
  }, [g.phase, g.mode, g.scores.you, progress.extra]);

  const switchMode = (mode: Mode) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    haptics.select();
    setG(newGame(mode));
  };

  const keptDice = g.dice.filter((d) => d.kept);
  const liveDice = live(g);
  const youWon = g.scores.you >= TARGET;
  const soloBest = Math.max((progress.extra?.soloBest as number) ?? 0, 0);

  return (
    <GameScreen
      bg="#2A1B12"
      header={
        <GameHeader
          dark
          title="Tavern Farkle"
          subtitle={g.mode === 'rival' ? `First to ${TARGET} · ${progress.wins} wins` : `Score attack · ${SOLO_TURNS} turns`}
          right={<IconPill dark glyph="📜" label="Scoring table" onPress={() => setShowRules((v) => !v)} />}
          help={HELP.farkle}
          onHelpToggle={setPaused}
        />
      }
    >
      {/* Mode switch */}
      <View style={styles.segment}>
        {(['rival', 'solo'] as Mode[]).map((m) => (
          <Pressable key={m} onPress={() => g.mode !== m && switchMode(m)} style={[styles.segBtn, g.mode === m && styles.segBtnOn]}>
            <Text style={[styles.segText, g.mode === m && { color: '#2A1B12' }]}>{m === 'rival' ? '⚔️ Vs Rival' : '🎯 Score Attack'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 14 }}>
        <PlayerPanel label="YOU" emoji="🧑" score={g.scores.you} active={isYou && g.phase !== 'over'} />
        {g.mode === 'rival' ? (
          <PlayerPanel label="OLD BARTOLO" emoji="🧔" score={g.scores.rival} active={!isYou && g.phase !== 'over'} />
        ) : (
          <View style={[styles.panel, { justifyContent: 'center' }]}>
            <Text style={styles.panelLabel}>TURNS LEFT</Text>
            <Text style={styles.panelScore}>{SOLO_TURNS - g.turnNo}</Text>
            <Text style={styles.panelSub}>Record {soloBest}</Text>
          </View>
        )}
      </View>

      {/* Pot */}
      <View style={{ alignItems: 'center', marginTop: 14 }}>
        <Text style={styles.potLabel}>{isYou ? 'YOUR TURN POT' : "RIVAL'S TURN POT"}</Text>
        <Text style={styles.pot}>{g.pot}</Text>
        <View style={{ height: 28, justifyContent: 'center' }}>
          {selDice.length ? (
            <View style={[styles.selChip, { backgroundColor: validSel ? colors.green : colors.red }]}>
              <Text style={styles.selChipText}>{validSel ? `+${sel} · ${describeSelection(selDice.map((d) => d.value))}` : 'Not a scoring combo'}</Text>
            </View>
          ) : g.phase === 'choosing' && isYou ? (
            <Text style={styles.hint}>Tap scoring dice to set them aside</Text>
          ) : g.phase === 'ready' && isYou ? (
            <Text style={styles.hint}>Roll six dice to start your turn</Text>
          ) : null}
        </View>
      </View>

      {/* Set aside row */}
      <View style={styles.keptRow}>
        <Text style={styles.keptLabel}>SET ASIDE</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {keptDice.length ? (
            keptDice.map((d) => (
              <View key={d.id} style={[styles.die, { width: 30, height: 30, opacity: 0.8 }]}>
                <DieFace value={d.value} size={26} />
              </View>
            ))
          ) : (
            <Text style={[styles.hint, { fontSize: 12 }]}>—</Text>
          )}
        </View>
      </View>

      {/* Felt tray */}
      <View style={styles.tray}>
        <View style={styles.trayInner}>
          {/* The tray stays empty until the dice are actually thrown. */}
          {g.phase === 'ready' ? (
            <View style={styles.trayEmpty}>
              <Text style={{ fontSize: 30, opacity: 0.5 }}>🎲</Text>
              <Text style={styles.trayEmptyText}>{isYou ? 'Tap Roll to throw six dice' : 'Bartolo is shaking the cup…'}</Text>
            </View>
          ) : null}
          {g.phase === 'ready' ? null : liveDice.map((d) => (
            <TrayDie
              key={d.id}
              die={d}
              size={64}
              rolling={g.phase === 'rolling'}
              spinValue={((spin + d.id) % 6) + 1}
              disabled={!isYou || g.phase !== 'choosing'}
              onPress={() => toggleDie(d.id)}
            />
          ))}
        </View>
      </View>

      <View style={{ flex: 1 }} />

      {/* Actions */}
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 14 }}>
        {g.phase === 'ready' || !isYou || g.phase === 'rolling' || g.phase === 'farkle' ? (
          <ChunkyButton
            label={!isYou ? 'Rival is playing…' : g.phase === 'rolling' ? 'Rolling…' : 'Roll dice'}
            icon="🎲"
            color={colors.yellow}
            textColor="#4A2C17"
            disabled={!isYou || g.phase !== 'ready'}
            onPress={roll}
            sound="none"
            size="lg"
            style={{ flex: 1 }}
          />
        ) : (
          <>
            <ChunkyButton
              label={`Roll ${liveDice.length - selDice.length === 0 ? 6 : liveDice.length - selDice.length}`}
              icon="🎲"
              color={colors.yellow}
              textColor="#4A2C17"
              disabled={!validSel}
              onPress={rollAgain}
              sound="none"
              size="lg"
              style={{ flex: 1 }}
            />
            <ChunkyButton
              label={validSel ? `Bank ${g.pot + sel}` : 'Bank'}
              icon="💰"
              color={colors.green}
              disabled={!validSel}
              onPress={bank}
              sound="none"
              size="lg"
              style={{ flex: 1 }}
            />
          </>
        )}
      </View>

      {showRules ? (
        <Pressable style={[StyleSheet.absoluteFill, styles.rulesScrim]} onPress={() => setShowRules(false)}>
          <View style={[styles.rules, { backgroundColor: colors.card }]}>
            <Text style={[styles.rulesTitle, { color: colors.ink }]}>Scoring</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {[
                ['Single 1', '100'],
                ['Single 5', '50'],
                ['Three 1s', '1000'],
                ['Three of a kind', 'face × 100'],
                ['Each extra die of a kind', '× 2'],
                ...STRAIGHTS.map((s) => [s.name, String(s.value)]),
              ].map(([k, v]) => (
                <View key={k} style={[styles.ruleRow, { borderBottomColor: colors.line }]}>
                  <Text style={[styles.ruleK, { color: colors.ink }]}>{k}</Text>
                  <Text style={styles.ruleV}>{v}</Text>
                </View>
              ))}
              <Text style={[styles.hint, { color: colors.inkSoft, marginTop: 10, textAlign: 'left' }]}>
                Set aside at least one scoring die each roll. Bank to keep your pot, or push your luck — a roll with no
                scoring dice is a FARKLE and you lose the pot. Use all six dice for HOT DICE and roll them all again.
              </Text>
            </ScrollView>
            <ChunkyButton label="Got it" onPress={() => setShowRules(false)} style={{ marginTop: 12 }} />
          </View>
        </Pressable>
      ) : null}

      {toast.node}

      <ResultOverlay
        visible={g.phase === 'over'}
        kind={youWon || g.mode === 'solo' ? 'win' : 'lose'}
        title={g.mode === 'solo' ? (g.scores.you >= TARGET ? 'Target smashed!' : 'Final tally') : youWon ? 'You beat Bartolo!' : 'Bartolo takes the pot'}
        message={g.mode === 'solo' ? `You scored ${g.scores.you} in ${g.turnNo} turns.` : youWon ? 'Drinks are on him tonight.' : 'Shake it off and roll again.'}
        stats={
          g.mode === 'rival'
            ? [
                { label: 'You', value: g.scores.you },
                { label: 'Rival', value: g.scores.rival },
              ]
            : [
                { label: 'Score', value: g.scores.you },
                { label: 'Record', value: Math.max(soloBest, g.scores.you) },
              ]
        }
        primary={{ label: 'Play again', onPress: () => switchMode(g.mode) }}
        secondary={{ label: g.mode === 'rival' ? 'Try score attack' : 'Challenge rival', onPress: () => switchMode(g.mode === 'rival' ? 'solo' : 'rival') }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    marginHorizontal: 14,
    marginBottom: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: radius.pill,
    padding: 4,
  },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center' },
  segBtnOn: { backgroundColor: '#F4D58D' },
  segText: { color: 'rgba(255,255,255,0.75)', fontWeight: '800', fontSize: 13 },
  panel: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: radius.md,
    padding: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  panelActive: { borderColor: '#F4D58D', backgroundColor: 'rgba(244,213,141,0.12)' },
  panelLabel: { color: 'rgba(255,255,255,0.6)', fontWeight: '900', fontSize: 10, letterSpacing: 0.8 },
  panelScore: { color: '#fff', fontWeight: '900', fontSize: 22 },
  panelSub: { color: 'rgba(255,255,255,0.55)', fontWeight: '700', fontSize: 11, marginTop: 4 },
  turnDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#F4D58D' },
  track: { height: 6, backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 3, marginTop: 8, overflow: 'hidden' },
  trackFill: { height: 6, backgroundColor: '#F4D58D', borderRadius: 3 },
  potLabel: { color: 'rgba(255,255,255,0.55)', fontWeight: '900', fontSize: 11, letterSpacing: 1 },
  pot: { color: '#F4D58D', fontWeight: '900', fontSize: 46, lineHeight: 52 },
  selChip: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.pill },
  selChipText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  hint: { color: 'rgba(255,255,255,0.6)', fontWeight: '700', fontSize: 13, textAlign: 'center' },
  keptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginTop: 8,
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  keptLabel: { color: 'rgba(255,255,255,0.45)', fontWeight: '900', fontSize: 10, letterSpacing: 1 },
  tray: {
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: radius.xl,
    backgroundColor: '#5B3A21',
    padding: 10,
    borderBottomWidth: 6,
    borderBottomColor: '#3D2614',
  },
  trayInner: {
    backgroundColor: '#2F6B45',
    borderRadius: radius.lg,
    minHeight: 190,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    alignContent: 'center',
    gap: 16,
    padding: 16,
  },
  trayEmpty: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  trayEmptyText: { color: 'rgba(255,255,255,0.7)', fontWeight: '800', fontSize: 14 },
  die: {
    backgroundColor: '#FFF8E7',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 4,
    borderBottomColor: '#D9CBA8',
  },
  dieSelected: { borderWidth: 3, borderColor: '#F4D58D', borderBottomWidth: 5, borderBottomColor: '#C9A24A', backgroundColor: '#FFFDF4' },
  rulesScrim: { backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20, zIndex: 50 },
  rules: { borderRadius: radius.xl, padding: 20 },
  rulesTitle: { fontSize: 22, fontWeight: '900', marginBottom: 10 },
  ruleRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1 },
  ruleK: { fontWeight: '700' },
  ruleV: { fontWeight: '900', color: colors.orange },
});
