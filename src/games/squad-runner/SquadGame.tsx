import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { Stack, useRouter } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as THREE from 'three';
import { ChunkyButton, GameHeader, GameScreen, ResultOverlay } from '@/design/components';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { playSound } from '@/design/sound';
import { colors, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import { createRun, STAGE_COUNT, stepRun, WEAPONS, type Run } from './engine';
import { isGlyphText, SquadScene, WORLD_H, type Fx } from './scene3d';

const ID = 'squad';

/* ------------------------------------------------------------------ */
/* HUD (memoized; only updates when its rounded values change)          */
/* ------------------------------------------------------------------ */

const WEAPON_PATHS = [
  'M8 6 H28 V10 H16 L14 16 H10 L11 10 H8 Z',
  'M2 7 H6 V6 H30 V5 H38 V7.5 H30 V9.5 H24 L25.5 15 H21.5 L20 9.5 H14 L12 13 H6 L5 10 H2 Z',
  'M2 7 H10 L12 6 H38 V9 H14 V11 H8 L6 13 H2 Z',
  'M17 4 H38 V6 H17 Z M17 8 H38 V10 H17 Z M17 12 H38 V14 H17 Z M4 3 H18 V15 H12 L11 18 H7 L8 15 H4 Z',
  'M17 4 H38 V6 H17 Z M17 8 H38 V10 H17 Z M17 12 H38 V14 H17 Z M4 3 H18 V15 H12 L11 18 H7 L8 15 H4 Z',
];

type HudState = { progress: number; squad: number; weapon: number; boss: boolean };

const Hud = memo(function Hud({ stage, progress, squad, weapon }: { stage: number } & Omit<HudState, 'boss'>) {
  return (
    <StageHud
      stage={stage}
      progress={progress}
      right={
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <View style={styles.hudPill}>
            <View style={styles.helmetDot} />
            <Text style={styles.hudText}>{squad}</Text>
          </View>
          <View style={styles.hudPill} accessibilityLabel={`Weapon: ${WEAPONS[weapon].name}`}>
            <Svg width={32} height={16} viewBox="0 0 40 20">
              <Path d={WEAPON_PATHS[weapon]} fill={weapon === 4 ? '#FF6AD5' : '#DDE5EE'} stroke="#FFFFFF" strokeWidth={0.9} />
            </Svg>
          </View>
        </View>
      }
    />
  );
});

/* ------------------------------------------------------------------ */
/* Field: GL view + simulation loop                                     */
/* ------------------------------------------------------------------ */

type EndStats = { squad: number; kills: number };

function Field({ stage, running, onEnd }: { stage: number; running: boolean; onEnd: (won: boolean, s: EndStats) => void }) {
  const run = useRef<Run>(createRun(stage, WORLD_H));
  const runningRef = useRef(running);
  runningRef.current = running;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const width = useRef(1);
  const drag = useRef({ startX: 50 });
  const raf = useRef(0);
  const sceneRef = useRef<SquadScene | null>(null);
  const [hud, setHud] = useState<HudState>({ progress: 0, squad: run.current.squad, weapon: 0, boss: false });
  const [banner, setBanner] = useState<{ text: string; color: string; key: number } | null>(null);
  const [glError, setGlError] = useState(false);
  const flash = useRef(new Animated.Value(0)).current;
  const flashColor = useRef('#5CC8FF');
  const [flashTint, setFlashTint] = useState('#5CC8FF');
  const bannerAnim = useRef(new Animated.Value(0)).current;
  const bannerSeq = useRef(0);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      sceneRef.current?.dispose();
    },
    [],
  );

  const pulse = (color: string, strength: number) => {
    if (flashColor.current !== color) {
      flashColor.current = color;
      setFlashTint(color);
    }
    flash.setValue(strength);
    Animated.timing(flash, { toValue: 0, duration: 320, useNativeDriver: true }).start();
  };
  const showBanner = (text: string, color: string) => {
    bannerSeq.current += 1;
    setBanner({ text, color, key: bannerSeq.current });
    bannerAnim.setValue(0);
    Animated.sequence([
      Animated.spring(bannerAnim, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 14 }),
      Animated.delay(650),
      Animated.timing(bannerAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  };

  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    let renderer: THREE.WebGLRenderer;
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    try {
      // expo-gl hands us a raw WebGL2 context; give three a minimal canvas shim around it.
      const canvas = {
        width: w,
        height: h,
        style: {},
        clientHeight: h,
        addEventListener: () => {},
        removeEventListener: () => {},
        getContext: () => gl,
      } as unknown as HTMLCanvasElement;
      renderer = new THREE.WebGLRenderer({ canvas, context: gl as unknown as WebGL2RenderingContext, antialias: true });
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
    } catch {
      setGlError(true);
      return;
    }
    const scene = new SquadScene(w / h);
    sceneRef.current = scene;
    const fx: Fx = { shake: 0, sx: 0, sy: 0 };
    const last: HudState = { ...hud };
    let prev = 0;
    let ended = false;

    const frame = (now: number) => {
      raf.current = requestAnimationFrame(frame);
      const dt = prev ? Math.min(0.05, (now - prev) / 1000) : 1 / 60;
      prev = now;
      const r = run.current;
      const live = runningRef.current && r.status === 'playing';
      if (live) {
        stepRun(r, dt);
        fx.shake *= Math.exp(-dt * 10);
        let hitSound = false;
        for (const e of r.events) {
          if (e === 'break') {
            playSound('boom', { volume: 0.5, throttleMs: 60 });
            haptics.medium();
            fx.shake = Math.max(fx.shake, 6);
          } else if (e === 'kill') {
            playSound('pop', { volume: 0.3, throttleMs: 60 });
            fx.shake = Math.max(fx.shake, 2);
          } else if (e === 'hit' && !hitSound) {
            hitSound = true;
            playSound('pop', { volume: 0.12, throttleMs: 90 });
          } else if (e === 'shoot') playSound('shoot', { volume: 0.22, throttleMs: 120 });
          else if (e === 'gate-good') {
            haptics.success();
            playSound('success');
            pulse('#5CC8FF', 0.35);
          } else if (e === 'gate-bad' || e === 'hurt') {
            haptics.error();
            playSound('error', { throttleMs: 150 });
            pulse('#FF3B3B', 0.3);
            fx.shake = Math.max(fx.shake, 9);
          } else if (e === 'upgrade') {
            haptics.success();
            playSound('coin');
            pulse('#FFE066', 0.35);
          } else if (e === 'streak') {
            haptics.light();
            playSound('coin', { volume: 0.5 });
          } else if (e === 'boss') haptics.heavy();
        }
        // Word floaters (weapon names, streaks) become a big banner; numbers stay in 3D.
        for (const f of r.floaters) if (f.t === r.t && !isGlyphText(f.text)) showBanner(f.text, f.color);
        fx.sx = fx.shake > 0.2 ? (Math.random() - 0.5) * fx.shake : 0;
        fx.sy = fx.shake > 0.2 ? (Math.random() - 0.5) * fx.shake : 0;

        const next: HudState = {
          progress: Math.round(Math.min(1, r.t / r.duration) * 50) / 50,
          squad: r.squad,
          weapon: r.weapon,
          boss: r.ents.some((e) => e.kind === 'boss'),
        };
        if (next.progress !== last.progress || next.squad !== last.squad || next.weapon !== last.weapon || next.boss !== last.boss) {
          Object.assign(last, next);
          setHud(next);
        }
        const status = r.status as Run['status'];
        if (status !== 'playing' && !ended) {
          ended = true;
          if (status === 'won') fx.shake = 12;
          onEndRef.current(status === 'won', { squad: r.squad, kills: r.kills });
        }
      }
      scene.update(r, fx);
      renderer.render(scene.scene, scene.camera);
      gl.endFrameEXP();
    };
    raf.current = requestAnimationFrame(frame);
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          drag.current.startX = run.current.squadX;
        },
        onPanResponderMove: (_, g) => {
          const r = run.current;
          if (r.status !== 'playing' || !runningRef.current) return;
          // 1.3× gain keeps one-thumb control snappy on small screens.
          r.squadX = Math.max(6, Math.min(94, drag.current.startX + (g.dx / (width.current / 100)) * 1.3));
        },
      }),
    [],
  );

  return (
    <View style={{ flex: 1 }}>
      <Hud stage={stage + 1} progress={run.current.status === 'won' ? 1 : hud.progress} squad={hud.squad} weapon={hud.weapon} />
      <View style={styles.field} onLayout={(e) => (width.current = e.nativeEvent.layout.width)} {...pan.panHandlers}>
        {glError ? (
          <View style={styles.glError}>
            <Text style={styles.glErrorText}>3D isn&apos;t available on this device.</Text>
          </View>
        ) : (
          <GLView style={StyleSheet.absoluteFill} onContextCreate={onContextCreate} />
        )}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: flashTint, opacity: flash }]} />
        {hud.boss ? <Text style={styles.bossWarn}>⚠ BOSS INCOMING ⚠</Text> : null}
        {banner ? (
          <Animated.View
            key={banner.key}
            pointerEvents="none"
            style={[
              styles.banner,
              { opacity: bannerAnim, transform: [{ scale: bannerAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] },
            ]}
          >
            <Text style={[styles.bannerText, { color: banner.color }]}>{banner.text}</Text>
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function SquadGame({ initialLevel }: GameProps) {
  const router = useRouter();
  const progress = useProgress(ID);
  const themeMode = useThemeMode();
  const [stage, setStage] = useState(() => Math.min(initialLevel ?? progress.level, STAGE_COUNT - 1));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'won' | 'lost'>('ready');
  const [attempt, setAttempt] = useState(0);
  const [stats, setStats] = useState<EndStats>({ squad: 0, kills: 0 });
  const [paused, setPaused] = useState(false);

  const begin = (st: number) => {
    setStage(st);
    setAttempt((a) => a + 1);
    setPhase('playing');
    haptics.medium();
  };
  const onEnd = (won: boolean, s: EndStats) => {
    setStats(s);
    if (won) {
      recordWin(ID, { unlockLevel: stage + 1, score: s.squad * 10 + s.kills });
      recordLevelStars(ID, stage, s.squad >= 60 ? 3 : s.squad >= 25 ? 2 : 1);
      playSound('win');
    } else playSound('lose');
    setPhase(won ? 'won' : 'lost');
  };

  return (
    <GameScreen
      bg={themeMode === 'dark' ? '#0A3A68' : '#0E5FA8'}
      header={<GameHeader dark title="Squad Runner" subtitle={`Stage ${stage + 1} of ${STAGE_COUNT}`} help={HELP.squad} onHelpToggle={setPaused} />}
    >
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Field key={`${stage}:${attempt}`} stage={stage} running={phase === 'playing' && !paused} onEnd={onEnd} />

      {phase === 'ready' ? (
        <View style={[styles.readyCard, { backgroundColor: colors.card }]}>
          <Text style={{ fontSize: 40 }}>👆</Text>
          <Text style={[styles.readyTitle, { color: colors.ink }]}>Stage {stage + 1}</Text>
          <Text style={[styles.readySub, { color: colors.inkSoft }]}>
            Drag to steer. Your squad fires automatically — hit blue gates, smash barrels for weapon drops, and take down the boss!
          </Text>
          <ChunkyButton label="Start" icon="▶" onPress={() => begin(stage)} size="lg" style={{ alignSelf: 'stretch', marginTop: 14 }} />
        </View>
      ) : null}

      <ResultOverlay
        visible={phase === 'won' || phase === 'lost'}
        kind={phase === 'won' ? 'win' : 'lose'}
        title={phase === 'won' ? 'Boss destroyed!' : 'Squad wiped out'}
        message={phase === 'won' ? 'Your squad made it across the bridge.' : 'Pick blue gates, grab weapon drops and dodge the big barrels.'}
        stats={[
          { label: 'Squad', value: stats.squad },
          { label: 'Kills', value: stats.kills },
          { label: 'Score', value: stats.squad * 10 + stats.kills },
        ]}
        primary={
          phase === 'won' && stage < STAGE_COUNT - 1
            ? { label: 'Next stage', onPress: () => begin(stage + 1) }
            : { label: 'Play again', onPress: () => begin(stage), color: phase === 'won' ? colors.green : colors.blue }
        }
        secondary={{ label: 'All levels', onPress: () => (router.canGoBack() ? router.back() : router.replace('/')) }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  hudPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.pill },
  helmetDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#3B8CFF', borderWidth: 1.5, borderColor: '#BFE0FF' },
  hudText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  field: { flex: 1, overflow: 'hidden', backgroundColor: '#8FD8FF' },
  glError: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  glErrorText: { color: '#0B3E86', fontWeight: '800' },
  bossWarn: {
    position: 'absolute',
    top: 8,
    alignSelf: 'center',
    color: '#FFD23F',
    fontWeight: '900',
    fontSize: 16,
    letterSpacing: 2,
    textShadowColor: '#7A1010',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 2 },
  },
  banner: { position: 'absolute', top: '28%', alignSelf: 'center' },
  bannerText: {
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 1,
    textShadowColor: '#10182E',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 3 },
  },
  readyCard: { position: 'absolute', left: 20, right: 20, top: '22%', borderRadius: radius.xl, padding: 20, alignItems: 'center' },
  readyTitle: { fontSize: 24, fontWeight: '900', marginTop: 4 },
  readySub: { fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 6 },
});
