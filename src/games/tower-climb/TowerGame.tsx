import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Pattern, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, ResultOverlay } from '@/design/components';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { CastleSilhouette, Cloud, Hills, makeStars, Moon, NIGHT, SkyRect, StarField, Tree } from '@/design/sky';
import { playSound } from '@/design/sound';
import { darken, lighten, radius } from '@/design/theme';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import { allEnemiesCleared, enterRoom, frontier, isEnemy, isStuck, STAGES, type Room, type Stage } from './stages';

const ID = 'tower';
const ROOM_H = 70;
const TOP_PAD = 64;
const GROUND_H = 22;
const GAP = 6;
const BORDER = 6;
const HERO_W = 26;
const HERO_H = 34;
const BADGE_H = 20;
const CHARCOAL = '#262A33';
/** Stone colour per tower: index 0 is the hero's tower. */
const TOWER_COLORS = ['#8496B2', '#9A62D8', '#4E86C8', '#C9566A', '#3E9E7C'];
const BLUE = '#2F7BEA';
const RED = '#E0303A';

type Layout = ReturnType<typeof computeLayout>;

function computeLayout(stage: Stage, boardW: number) {
  const cols = stage.towers.length + 1;
  const colW = (boardW - GAP * (cols - 1)) / cols;
  const maxRooms = Math.max(...stage.towers.map((t) => t.length));
  const boardH = TOP_PAD + maxRooms * ROOM_H + GROUND_H;
  const groundY = boardH - GROUND_H;
  const colX = (c: number) => c * (colW + GAP);
  const roomTop = (ri: number) => groundY - (ri + 1) * ROOM_H;
  /** Hero's top-left (badge included) when standing in column c, floor ri. */
  const heroAt = (c: number, ri: number) => ({ x: colX(c) + BORDER + 3, y: roomTop(ri) + ROOM_H - BORDER - 1 - HERO_H - BADGE_H });
  return { cols, colW, boardW, boardH, groundY, colX, roomTop, heroAt };
}

/** Linear blend of two #rrggbb colours. */
function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Bold number with a white outline (stroke pass under a fill pass). */
function OutlinedNumber({ text, color, w, h, size }: { text: string; color: string; w: number; h: number; size: number }) {
  const y = h / 2 + size * 0.36;
  return (
    <Svg width={w} height={h}>
      <SvgText x={w / 2} y={y} fontSize={size} fontWeight="900" fontFamily="Arial" textAnchor="middle" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={4} strokeLinejoin="round">
        {text}
      </SvgText>
      <SvgText x={w / 2} y={y} fontSize={size} fontWeight="900" fontFamily="Arial" textAnchor="middle" fill={color}>
        {text}
      </SvgText>
    </Svg>
  );
}

/* ------------------------------------------------------------------ */
/* Static backdrop: night sky + stone towers (memoized per stage)       */
/* ------------------------------------------------------------------ */

const Backdrop = memo(function Backdrop({ stageIdx, boardW }: { stageIdx: number; boardW: number }) {
  const stage = STAGES[stageIdx];
  const L = computeLayout(stage, boardW);
  const stars = makeStars(stageIdx * 97 + 13, 34, 0, 0, boardW, L.groundY - 60, 0.3);
  const towers = [[{ t: 'add', v: 0 } as Room], ...stage.towers];

  return (
    <Svg width={L.boardW} height={L.boardH} style={StyleSheet.absoluteFill}>
      <Defs>
        {TOWER_COLORS.map((c, i) => (
          <Pattern key={i} id={`tcBlk${i}`} width="8" height="8" patternUnits="userSpaceOnUse">
            <Rect width="8" height="8" fill={darken(c, 0.35)} />
            <Rect x="0.7" y="0.7" width="6.6" height="6.6" rx="1" fill={c} />
            <Rect x="1.3" y="1.2" width="5.2" height="1.3" rx="0.6" fill={lighten(c, 0.3)} />
          </Pattern>
        ))}
        <Pattern id="tcInner" width="14" height="7" patternUnits="userSpaceOnUse">
          <Path d="M0 0.3H14M0 3.8H14M7 0V3.5M0 3.5V7M14 3.5V7" stroke="#FFFFFF" strokeOpacity={0.07} strokeWidth={0.8} />
        </Pattern>
        <RadialGradient id="tcTorch" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFC066" stopOpacity={0.55} />
          <Stop offset="1" stopColor="#FFC066" stopOpacity={0} />
        </RadialGradient>
        {TOWER_COLORS.map((c, i) => (
          <LinearGradient key={i} id={`tcRoom${i}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={mix(c, '#141A3A', 0.62)} />
            <Stop offset="1" stopColor={mix(c, '#141A3A', 0.42)} />
          </LinearGradient>
        ))}
      </Defs>
      <SkyRect id="tcSky" w={L.boardW} h={L.boardH} />
      <StarField stars={stars} scale={1.6} />
      <Moon id="tcMoon" x={L.boardW - 40} y={34} r={16} crescent />
      <Cloud x={L.boardW * 0.22} y={L.groundY - 90} s={56} />
      <Cloud x={L.boardW * 0.8} y={L.groundY - 150} s={44} opacity={0.4} />
      <Cloud x={L.boardW * 0.55} y={64} s={30} opacity={0.3} />
      {/* Distant castle peeks over the hero's one-room tower. */}
      <CastleSilhouette x={2} y={L.groundY} s={Math.min(16, L.colW / 4.5)} color={NIGHT.far} />
      <Hills x0={0} x1={L.boardW} baseY={L.groundY} height={34} color={NIGHT.far} seed={stageIdx + 4} />
      {[0.12, 0.33, 0.61, 0.86].map((f, i) => (
        <Tree key={i} x={L.boardW * f} y={L.groundY} s={30 + (i % 2) * 10} color={NIGHT.near} />
      ))}

      {towers.map((rooms, c) => {
        const x = L.colX(c);
        const top = L.roomTop(rooms.length - 1) - BORDER;
        const ci = c % TOWER_COLORS.length;
        const color = TOWER_COLORS[ci];
        const merlons = 4;
        const mw = L.colW / (merlons * 2 - 1);
        return (
          <G key={c}>
            {Array.from({ length: merlons }, (_, k) => (
              <Rect key={k} x={x + k * 2 * mw} y={top - 10} width={mw} height={11} fill={`url(#tcBlk${ci})`} stroke={darken(color, 0.45)} strokeWidth={1} />
            ))}
            <Rect x={x} y={top} width={L.colW} height={L.groundY - top + 2} fill={`url(#tcBlk${ci})`} stroke={darken(color, 0.45)} strokeWidth={1.2} />
            {rooms.map((_, ri) => {
              const rx = x + BORDER;
              const ry = L.roomTop(ri) + BORDER / 2;
              const rw = L.colW - BORDER * 2;
              const rh = ROOM_H - BORDER;
              const tx = rx + 8;
              const ty = ry + 15;
              return (
                <G key={ri}>
                  <Rect x={rx} y={ry} width={rw} height={rh} fill={`url(#tcRoom${ci})`} />
                  <Rect x={rx} y={ry} width={rw} height={rh} fill="url(#tcInner)" />
                  <Rect x={rx} y={ry} width={rw} height={3} fill="rgba(0,0,0,0.3)" />
                  {/* Wall torch */}
                  <Circle cx={tx} cy={ty - 4} r={12} fill="url(#tcTorch)" />
                  <Path d={`M${tx - 2.6} ${ty} Q${tx} ${ty + 3} ${tx + 2.6} ${ty} Z`} fill="#3B404B" />
                  <Path d={`M${tx} ${ty - 8} C${tx + 2.6} ${ty - 4} ${tx + 2.4} ${ty} ${tx} ${ty} C${tx - 2.4} ${ty} ${tx - 2.6} ${ty - 4} ${tx} ${ty - 8} Z`} fill="#FF8A1F" />
                  <Path d={`M${tx} ${ty - 5} C${tx + 1.4} ${ty - 2.6} ${tx + 1.3} ${ty} ${tx} ${ty} C${tx - 1.3} ${ty} ${tx - 1.4} ${ty - 2.6} ${tx} ${ty - 5} Z`} fill="#FFE27A" />
                </G>
              );
            })}
          </G>
        );
      })}
      <Rect x={0} y={L.groundY} width={L.boardW} height={GROUND_H} fill="#1E3A2E" />
      <Rect x={0} y={L.groundY} width={L.boardW} height={3} fill="#3E7A52" />
      <Path d={Array.from({ length: Math.ceil(L.boardW / 18) }, (_, i) => `M${i * 18 + 4} ${L.groundY + 10}h9v5h-9Z`).join('')} fill="#16291F" />
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Room icons (40 × 40 viewBox): solid silhouettes that read at ~30px   */
/* ------------------------------------------------------------------ */

function Goblin() {
  const c = '#5E9E4C';
  const o = '#264420';
  return (
    <G>
      <Line x1={27} y1={24} x2={35} y2={10} stroke="#7A4E2A" strokeWidth={3.4} strokeLinecap="round" />
      <Circle cx={35.5} cy={9} r={3.6} fill="#8B5A30" />
      <Rect x={13} y={30} width={4.5} height={9} rx={2} fill={o} />
      <Rect x={21} y={30} width={4.5} height={9} rx={2} fill={o} />
      <Ellipse cx={19} cy={25} rx={9} ry={8.5} fill={c} stroke={o} strokeWidth={1.4} />
      <Polygon points="15,13 4,9 13,18" fill={c} stroke={o} strokeWidth={1.2} strokeLinejoin="round" />
      <Polygon points="29,13 38,6 31,18" fill={c} stroke={o} strokeWidth={1.2} strokeLinejoin="round" />
      <Circle cx={22} cy={15} r={7.5} fill={c} stroke={o} strokeWidth={1.4} />
      <Circle cx={20} cy={14} r={1.6} fill="#FFE14D" />
      <Circle cx={25} cy={14} r={1.6} fill="#FFE14D" />
      <Path d="M19 19 Q22.5 21.5 26 19" stroke={o} strokeWidth={1.3} fill="none" strokeLinecap="round" />
    </G>
  );
}

function Ghoul() {
  const c = '#7FA79C';
  const o = '#33504A';
  return (
    <G>
      <Path d="M28 22 L33 37 M12 27 L7 37 M18 30 L17 38 M23 29 L25 38" stroke={o} strokeWidth={3} strokeLinecap="round" />
      <Path d="M6 28 Q8 14 22 14 Q30 14 32 20 Q28 26 20 29 Q12 31 6 28 Z" fill={c} stroke={o} strokeWidth={1.4} strokeLinejoin="round" />
      <Circle cx={31} cy={18} r={6} fill={c} stroke={o} strokeWidth={1.4} />
      <Circle cx={33} cy={17} r={1.4} fill="#FF4B4B" />
      <Path d="M31 21.5 H35" stroke={o} strokeWidth={1.2} strokeLinecap="round" />
      <Path d="M12 17 Q16 13 20 15" stroke={lighten(c, 0.3)} strokeWidth={1.2} fill="none" strokeLinecap="round" />
    </G>
  );
}

function Imp() {
  const c = '#C2384C';
  const o = '#5A0F1A';
  return (
    <G>
      <Path d="M20 16 L2 6 L7 18 L2 26 L14 22 Z" fill="#7A1F2B" stroke={o} strokeWidth={1} strokeLinejoin="round" />
      <Path d="M20 16 L38 6 L33 18 L38 26 L26 22 Z" fill="#7A1F2B" stroke={o} strokeWidth={1} strokeLinejoin="round" />
      <Path d="M14 35 L20 27 L26 35 L22 39 H18 Z" fill={c} stroke={o} strokeWidth={1} />
      <Circle cx={20} cy={20} r={9} fill={c} stroke={o} strokeWidth={1.4} />
      <Polygon points="14,13 12,4 18,11" fill={c} stroke={o} strokeWidth={1} />
      <Polygon points="26,13 28,4 22,11" fill={c} stroke={o} strokeWidth={1} />
      <Circle cx={17} cy={19} r={1.8} fill="#FFE14D" />
      <Circle cx={23} cy={19} r={1.8} fill="#FFE14D" />
      <Path d="M16.5 24 Q20 26.5 23.5 24" stroke={o} strokeWidth={1.4} fill="none" />
    </G>
  );
}

function Dragon() {
  return (
    <G>
      <Path d="M20 16 L1 3 L6 18 L0 27 L13 24 Z" fill="#7E1717" stroke="#3E0808" strokeWidth={1} strokeLinejoin="round" />
      <Path d="M20 16 L39 3 L34 18 L40 27 L27 24 Z" fill="#7E1717" stroke="#3E0808" strokeWidth={1} strokeLinejoin="round" />
      <Path d="M10 18 Q10 8 20 8 Q30 8 30 18 L33 30 Q28 38.5 20 38.5 Q12 38.5 7 30 Z" fill="#D63031" stroke="#4E0B0B" strokeWidth={1.4} />
      <Polygon points="12,11 8,0 16,9" fill="#FFD54F" stroke="#8A6A10" strokeWidth={0.8} />
      <Polygon points="28,11 32,0 24,9" fill="#FFD54F" stroke="#8A6A10" strokeWidth={0.8} />
      <Polygon points="13,17 19,19 13,21.5" fill="#FFE14D" />
      <Polygon points="27,17 21,19 27,21.5" fill="#FFE14D" />
      <Path d="M13 28 Q20 34.5 27 28 Z" fill="#3A0707" />
      <Polygon points="15,28.6 16.5,31 18,29.4" fill="#fff" />
      <Polygon points="22,29.4 23.5,31 25,28.6" fill="#fff" />
    </G>
  );
}

function Sword({ bronze }: { bronze?: boolean }) {
  const blade = bronze ? '#C8743C' : '#F0F4F9';
  const edge = bronze ? '#6E3612' : '#6F7A8A';
  const shine = bronze ? '#F0A66A' : '#FFFFFF';
  const guard = bronze ? '#8E4A1E' : '#D9A520';
  return (
    <G transform="rotate(40 20 20)">
      <Path d="M17.2 27 V6 L20 0.5 L22.8 6 V27 Z" fill={blade} stroke={edge} strokeWidth={1.1} strokeLinejoin="round" />
      <Path d="M19.2 5 V25.5" stroke={shine} strokeWidth={1.1} strokeLinecap="round" />
      <Rect x={10.5} y={26.3} width={19} height={3.6} rx={1.8} fill={guard} stroke={darken(guard, 0.4)} strokeWidth={0.9} />
      <Rect x={18.3} y={29.9} width={3.4} height={6.6} rx={1} fill="#5A3418" />
      <Circle cx={20} cy={37.6} r={2.3} fill={guard} stroke={darken(guard, 0.4)} strokeWidth={0.9} />
    </G>
  );
}

function PoisonFlask() {
  return (
    <G>
      <Rect x={16} y={2} width={8} height={4.5} rx={1.5} fill="#8D5A2B" stroke="#4E2E10" strokeWidth={0.8} />
      <Rect x={16.8} y={6} width={6.4} height={7} fill="#E8F4FF" stroke="#5F6E86" strokeWidth={1} />
      <Circle cx={20} cy={25} r={12} fill="#E8F4FF" stroke="#5F6E86" strokeWidth={1.4} />
      <Path d="M8.3 26.5 A12 12 0 0 0 31.7 26.5 Q26 23.5 20 25.5 Q14 27.5 8.3 26.5 Z" fill="#9B3FD6" />
      <Circle cx={20} cy={21.5} r={4.4} fill="#FFFFFF" stroke="#2B2D33" strokeWidth={0.9} />
      <Rect x={17.8} y={24.4} width={4.4} height={2.6} fill="#FFFFFF" stroke="#2B2D33" strokeWidth={0.9} />
      <Circle cx={18.4} cy={21.4} r={1.1} fill="#2B2D33" />
      <Circle cx={21.6} cy={21.4} r={1.1} fill="#2B2D33" />
      <Ellipse cx={14.5} cy={19.5} rx={1.6} ry={2.6} fill="#FFFFFF" opacity={0.75} />
    </G>
  );
}

function Chest() {
  return (
    <G>
      <Path d="M5 17 Q5 8 20 8 Q35 8 35 17 Z" fill="#A0622D" stroke="#5A3414" strokeWidth={1.2} />
      <Rect x={5} y={17} width={30} height={18} rx={2} fill="#8A4F1F" stroke="#5A3414" strokeWidth={1.2} />
      <Rect x={5} y={16} width={30} height={3} fill="#FFC83D" />
      <Rect x={17} y={14} width={6} height={8} rx={1} fill="#FFC83D" stroke="#B8860B" strokeWidth={0.8} />
    </G>
  );
}

const RoomIcon = memo(function RoomIcon({ room, variant, size }: { room: Room; variant: number; size: number }) {
  let icon;
  switch (room.t) {
    case 'enemy':
      icon = [<Goblin key="g" />, <Ghoul key="h" />, <Imp key="i" />][variant % 3];
      break;
    case 'boss':
      icon = <Dragon />;
      break;
    case 'mul':
      icon = <Sword />;
      break;
    case 'div':
      icon = <Sword bronze />;
      break;
    case 'sub':
      icon = <PoisonFlask />;
      break;
    case 'add':
      icon = <Chest />;
      break;
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      {icon}
    </Svg>
  );
});

function roomLabel(r: Room) {
  switch (r.t) {
    case 'enemy':
    case 'boss':
      return String(r.v);
    case 'mul':
      return `×${r.v}`;
    case 'div':
      return `÷${r.v}`;
    case 'sub':
      return `−${r.v}`;
    case 'add':
      return `+${r.v}`;
  }
}

/** Blue for the hero and boosts, red for threats and penalties. */
const badgeColor = (r: Room) => (r.t === 'mul' || r.t === 'add' ? BLUE : RED);

function StickHero({ dead }: { dead?: boolean }) {
  const c = dead ? '#B03A3A' : CHARCOAL;
  return (
    <Svg width={HERO_W} height={HERO_H} viewBox="0 0 26 34" style={dead ? { transform: [{ rotate: '-90deg' }] } : undefined}>
      <Line x1={19} y1={11} x2={24.5} y2={1.5} stroke="#E8EDF5" strokeWidth={2} strokeLinecap="round" />
      <Line x1={16.5} y1={10} x2={21} y2={12.6} stroke="#D9A520" strokeWidth={1.8} strokeLinecap="round" />
      <Circle cx={12} cy={5.5} r={4.4} fill={c} />
      <Line x1={12} y1={9.5} x2={12} y2={21} stroke={c} strokeWidth={2.8} strokeLinecap="round" />
      <Line x1={12} y1={13} x2={5.5} y2={18.5} stroke={c} strokeWidth={2.3} strokeLinecap="round" />
      <Line x1={12} y1={13} x2={19} y2={11} stroke={c} strokeWidth={2.3} strokeLinecap="round" />
      <Line x1={12} y1={21} x2={7} y2={32} stroke={c} strokeWidth={2.5} strokeLinecap="round" />
      <Line x1={12} y1={21} x2={17} y2={32} stroke={c} strokeWidth={2.5} strokeLinecap="round" />
      <Circle cx={12} cy={13} r={1.5} fill={c} />
      <Circle cx={12} cy={21} r={1.6} fill={c} />
    </Svg>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function TowerGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  useThemeMode(); // scene art is fixed; overlays/modals read theme tokens at render
  const { width } = useWindowDimensions();
  const [stageIdx, setStageIdx] = useState(() => Math.min(initialLevel ?? progress.level, STAGES.length - 1));
  const fails = useRef(0);
  const stage = STAGES[stageIdx];
  const [power, setPower] = useState(stage.hero);
  const [cleared, setCleared] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<null | 'won' | 'dead' | 'stuck'>(null);
  const [float, setFloat] = useState<{ text: string; x: number; y: number; good: boolean; key: number } | null>(null);

  const boardW = Math.min(width, 520) - 20;
  const L: Layout = computeLayout(stage, boardW);
  const iconSize = Math.max(26, Math.min(40, L.colW - BORDER * 2 - 8, ROOM_H - BADGE_H - 16));

  const heroPos = useRef(new Animated.ValueXY(L.heroAt(0, 0))).current;
  const heroSpot = useRef(L.heroAt(0, 0));
  const badge = useRef(new Animated.Value(1)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const reset = (idx = stageIdx) => {
    const home = computeLayout(STAGES[idx], boardW).heroAt(0, 0);
    setPower(STAGES[idx].hero);
    setCleared(new Set());
    setBusy(false);
    setResult(null);
    setFloat(null);
    heroPos.stopAnimation();
    heroPos.setValue(home);
    heroSpot.current = home;
  };
  const goStage = (idx: number) => {
    fails.current = 0;
    setStageIdx(idx);
    reset(idx);
  };

  const front = frontier(stage, cleared);
  const enemyTotal = stage.towers.flat().filter(isEnemy).length;
  const enemiesDone = stage.towers.reduce((n, rooms, ti) => n + rooms.filter((r, ri) => isEnemy(r) && cleared.has(`${ti}:${ri}`)).length, 0);

  const enter = (ti: number, ri: number) => {
    if (busy || result || front[ti] !== ri) return;
    const room = stage.towers[ti][ri];
    setBusy(true);
    haptics.light();
    playSound('whoosh', { volume: 0.5 });
    const from = heroSpot.current;
    const to = L.heroAt(ti + 1, ri);
    heroSpot.current = to;
    const peak = Math.min(from.y, to.y) - 36;
    Animated.parallel([
      Animated.timing(heroPos.x, { toValue: to.x, duration: 440, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.sequence([
        Animated.timing(heroPos.y, { toValue: peak, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(heroPos.y, { toValue: to.y, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    ]).start(() => {
      const next = enterRoom(power, room);
      const fx = L.colX(ti + 1) + L.colW / 2;
      const fy = L.roomTop(ri) + 4;
      if (next === null) {
        haptics.error();
        playSound('error');
        fails.current += 1;
        setResult('dead');
        setBusy(false);
        return;
      }
      const delta = next - power;
      setPower(next);
      const c2 = new Set(cleared);
      c2.add(`${ti}:${ri}`);
      setCleared(c2);
      setFloat({ text: delta >= 0 ? `+${delta}` : `${delta}`, x: fx, y: fy, good: delta >= 0, key: Date.now() });
      floatAnim.setValue(0);
      Animated.timing(floatAnim, { toValue: 1, duration: 750, useNativeDriver: true }).start();
      badge.setValue(1.5);
      Animated.spring(badge, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 14 }).start();
      if (isEnemy(room)) {
        haptics.medium();
        playSound(room.t === 'boss' ? 'boom' : 'pop');
      } else if (delta >= 0) {
        haptics.success();
        playSound('coin');
      } else {
        haptics.warning();
        playSound('error');
      }
      if (allEnemiesCleared(stage, c2)) {
        setTimeout(() => {
          setResult('won');
          playSound('win');
          recordWin(ID, { unlockLevel: stageIdx + 1, score: stageIdx + 1 });
          recordLevelStars(ID, stageIdx, 3 - Math.min(2, fails.current));
        }, 500);
      } else if (isStuck(stage, c2, next)) {
        fails.current += 1;
        setTimeout(() => setResult('stuck'), 700);
      }
      setBusy(false);
    });
  };

  let enemyCounter = 0;
  const badgeW = L.colW - BORDER * 2;
  const heroLabel = String(power);

  return (
    <GameScreen
      bg={NIGHT.top}
      header={
        <GameHeader
          dark
          title="Tower Climb"
          subtitle={`${STAGES.length} stages`}
          right={<IconPill dark glyph="↻" label="Restart stage" onPress={() => reset()} />}
          help={HELP.tower}
        />
      }
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 16, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
        <StageHud stage={stageIdx + 1} progress={result === 'won' ? 1 : enemiesDone / Math.max(1, enemyTotal)} />
        <Text style={styles.legendText}>Tap the glowing room at the bottom of any tower. Beat weaker foes to absorb their power.</Text>

        <View style={{ width: L.boardW, height: L.boardH, marginTop: 8, borderRadius: radius.lg, overflow: 'hidden' }}>
          <Backdrop stageIdx={stageIdx} boardW={boardW} />

          {stage.towers.map((rooms, ti) =>
            rooms.map((room, ri) => {
              const key = `${ti}:${ri}`;
              const done = cleared.has(key);
              const variant = isEnemy(room) ? enemyCounter++ : 0;
              const isFront = front[ti] === ri && !done;
              const x = L.colX(ti + 1);
              const top = L.roomTop(ri);
              const glow = lighten(TOWER_COLORS[(ti + 1) % TOWER_COLORS.length], 0.45);
              return (
                <Pressable
                  key={key}
                  onPress={() => enter(ti, ri)}
                  disabled={!isFront || busy || !!result}
                  accessibilityRole="button"
                  accessibilityLabel={`Tower ${ti + 1} room ${ri + 1}: ${room.t} ${roomLabel(room)}`}
                  style={[styles.room, { left: x + BORDER, top: top + BORDER / 2, width: L.colW - BORDER * 2, height: ROOM_H - BORDER }]}
                >
                  {isFront ? (
                    <Animated.View
                      pointerEvents="none"
                      style={[StyleSheet.absoluteFill, styles.frontGlow, { borderColor: glow, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }]}
                    />
                  ) : null}
                  {!done ? (
                    <View style={[styles.roomContent, { opacity: isFront ? 1 : 0.78 }]}>
                      <OutlinedNumber text={roomLabel(room)} color={badgeColor(room)} w={badgeW} h={BADGE_H} size={15} />
                      <RoomIcon room={room} variant={variant} size={iconSize} />
                    </View>
                  ) : null}
                </Pressable>
              );
            }),
          )}

          {/* Hero (translate-only so the hop runs on the native driver) */}
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: HERO_W,
              alignItems: 'center',
              transform: [{ translateX: heroPos.x }, { translateY: heroPos.y }],
            }}
          >
            <Animated.View style={{ transform: [{ scale: badge }] }}>
              <OutlinedNumber text={heroLabel} color={BLUE} w={Math.max(34, heroLabel.length * 10 + 10)} h={BADGE_H} size={15} />
            </Animated.View>
            <StickHero dead={result === 'dead'} />
          </Animated.View>

          {float ? (
            <Animated.Text
              key={float.key}
              pointerEvents="none"
              style={[
                styles.float,
                {
                  left: float.x - 45,
                  top: float.y,
                  color: float.good ? '#7CFFB2' : '#FF8A8A',
                  opacity: floatAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
                  transform: [{ translateY: floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -38] }) }],
                },
              ]}
            >
              {float.text}
            </Animated.Text>
          ) : null}
        </View>
      </ScrollView>

      <ResultOverlay
        visible={result !== null}
        kind={result === 'won' ? 'win' : 'lose'}
        title={result === 'won' ? 'Tower conquered!' : result === 'stuck' ? 'No safe moves' : 'Defeated!'}
        message={
          result === 'won'
            ? `Final power ${power}.`
            : result === 'stuck'
              ? 'Every open room is too dangerous now. Try a different order.'
              : 'That room was too much for you. Grow first, then strike.'
        }
        stats={[
          { label: 'Power', value: power },
          { label: 'Stage', value: `${stageIdx + 1}/${STAGES.length}` },
        ]}
        primary={
          result === 'won'
            ? stageIdx < STAGES.length - 1
              ? { label: 'Next stage', onPress: () => goStage(stageIdx + 1) }
              : { label: 'Play again', onPress: () => reset() }
            : { label: 'Retry', onPress: () => reset(), color: BLUE }
        }
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  legendText: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', fontSize: 12, textAlign: 'center', marginTop: 2 },
  room: { position: 'absolute', borderRadius: 3 },
  frontGlow: { borderWidth: 2.5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.07)' },
  roomContent: { flex: 1, alignItems: 'center', paddingTop: 2 },
  float: { position: 'absolute', width: 90, textAlign: 'center', fontWeight: '900', fontSize: 22, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
});
