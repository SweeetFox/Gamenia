import { memo, useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { RANK_LABELS, isRed, rankOf, suitOf, type Card } from './logic';

/** Original card art: crisp white faces, vector pips, simple emblem court cards, lattice-diamond backs. */
export const CARD_RED = '#D22B3F';
export const CARD_BLACK = '#1F2433';
const GOLD = '#E8B530';

/* ------------------------------- suit shapes ------------------------------ */
// Each suit is drawn in a 100×100 box.

const HEART = 'M50 90 C22 70 4 54 4 32 C4 16 16 6 30 6 C39 6 46 11 50 19 C54 11 61 6 70 6 C84 6 96 16 96 32 C96 54 78 70 50 90 Z';
const DIAMOND = 'M50 3 Q63 28 88 50 Q63 72 50 97 Q37 72 12 50 Q37 28 50 3 Z';
const SPADE =
  'M50 4 C70 24 94 38 94 60 C94 74 84 82 72 82 C64 82 58 78 54 72 C55 82 59 90 68 96 L32 96 C41 90 45 82 46 72 C42 78 36 82 28 82 C16 82 6 74 6 60 C6 38 30 24 50 4 Z';
const CLUB_STEM = 'M46 62 C46 80 41 90 32 96 L68 96 C59 90 54 80 54 62 Z';

export function SuitShape({ suit, color }: { suit: number; color: string }) {
  if (suit === 1) return <Path d={HEART} fill={color} />;
  if (suit === 2) return <Path d={DIAMOND} fill={color} />;
  if (suit === 0) return <Path d={SPADE} fill={color} />;
  return (
    <G>
      <Circle cx={50} cy={28} r={20} fill={color} />
      <Circle cx={27} cy={60} r={20} fill={color} />
      <Circle cx={73} cy={60} r={20} fill={color} />
      <Circle cx={50} cy={52} r={12} fill={color} />
      <Path d={CLUB_STEM} fill={color} />
    </G>
  );
}

const place = (x: number, y: number, size: number) => `translate(${x} ${y}) scale(${size / 100})`;

/** Court-card emblems (original simple shapes) drawn in a 100×100 box. */
function Emblem({ rank, suit, ink, tint }: { rank: number; suit: number; ink: string; tint: string }) {
  if (rank === 13) {
    return (
      <G>
        <Path d="M16 58 L12 20 L33 38 L50 8 L67 38 L88 20 L84 58 Z" fill={ink} />
        <Rect x={16} y={60} width={68} height={9} rx={3} fill={ink} />
        <Circle cx={12} cy={20} r={6} fill={GOLD} />
        <Circle cx={50} cy={8} r={7} fill={GOLD} />
        <Circle cx={88} cy={20} r={6} fill={GOLD} />
        <Circle cx={50} cy={46} r={6} fill={tint} />
        <G transform={place(38, 74, 24)}>
          <SuitShape suit={suit} color={ink} />
        </G>
      </G>
    );
  }
  if (rank === 12) {
    const petals = [0, 1, 2, 3, 4, 5].map((k) => {
      const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
      return <Circle key={k} cx={50 + Math.cos(a) * 21} cy={42 + Math.sin(a) * 21} r={14} fill={ink} />;
    });
    return (
      <G>
        {petals}
        <Circle cx={50} cy={42} r={13} fill={tint} />
        <Circle cx={50} cy={42} r={7} fill={GOLD} />
        <G transform={place(38, 74, 24)}>
          <SuitShape suit={suit} color={ink} />
        </G>
      </G>
    );
  }
  // Jack: a shield with the suit.
  return (
    <G>
      <Path d="M20 8 L80 8 L80 46 Q80 78 50 94 Q20 78 20 46 Z" fill={ink} />
      <Path d="M28 16 L72 16 L72 46 Q72 72 50 84 Q28 72 28 46 Z" fill={tint} />
      <G transform={place(33, 26, 34)}>
        <SuitShape suit={suit} color={ink} />
      </G>
      <Rect x={44} y={0} width={12} height={10} rx={3} fill={GOLD} />
    </G>
  );
}

/* --------------------------------- faces ---------------------------------- */

const CardFace = memo(function CardFace({ card, w, h, dark }: { card: Card; w: number; h: number; dark: boolean }) {
  const rank = rankOf(card);
  const suit = suitOf(card);
  const ink = isRed(card) ? CARD_RED : CARD_BLACK;
  const label = RANK_LABELS[rank];
  const fs = Math.round(w * (label.length > 1 ? 0.28 : 0.31));
  const pip = Math.round(w * 0.24);
  const r = Math.max(4, Math.round(w * 0.1));
  const court = rank > 10;
  const big = rank === 1 ? w * 0.56 : w * 0.46;
  const tint = isRed(card) ? '#FDEBEC' : '#E9EDF6';
  const bx = w * 0.13;
  const by = h * 0.33;
  const bw = w * 0.74;
  const bh = h * 0.6;
  const em = Math.min(bw, bh) * 0.92;
  return (
    <View style={[styles.face, { borderRadius: r, backgroundColor: dark ? '#F3F1EB' : '#FFFFFF' }]}>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <G transform={place(w - pip - 3, 3, pip)}>
          <SuitShape suit={suit} color={ink} />
        </G>
        {court ? (
          <G>
            <Rect x={bx} y={by} width={bw} height={bh} rx={4} fill={tint} stroke={ink} strokeWidth={1} />
            <G transform={place(bx + (bw - em) / 2, by + (bh - em) / 2, em)}>
              <Emblem rank={rank} suit={suit} ink={ink} tint={tint} />
            </G>
          </G>
        ) : (
          <G>
            {rank === 1 ? <Circle cx={w / 2} cy={h * 0.6} r={big * 0.66} fill="none" stroke={ink} strokeWidth={1} opacity={0.35} /> : null}
            <G transform={place((w - big) / 2, h * 0.6 - big / 2, big)}>
              <SuitShape suit={suit} color={ink} />
            </G>
          </G>
        )}
      </Svg>
      <Text style={[styles.rank, { top: 1, color: ink, fontSize: fs, lineHeight: fs + 2, left: Math.max(2, w * 0.05) }]}>{label}</Text>
      <Text
        style={[
          styles.rank,
          { color: ink, fontSize: Math.round(fs * 0.6), lineHeight: Math.round(fs * 0.6) + 2, right: 3, bottom: 1, transform: [{ rotate: '180deg' }], opacity: 0.85 },
        ]}
      >
        {label}
      </Text>
    </View>
  );
});

/* --------------------------------- backs ---------------------------------- */

const CardBack = memo(function CardBack({ w, dark }: { w: number; dark: boolean }) {
  const r = Math.max(4, Math.round(w * 0.1));
  const base = dark ? '#2B3A86' : '#3550B8';
  const line = dark ? 'rgba(173,190,255,0.55)' : 'rgba(196,208,255,0.7)';
  const d = w * 0.38;
  return (
    <View style={[styles.back, { borderRadius: r, backgroundColor: base }]}>
      <View style={[styles.backInner, { borderRadius: Math.max(2, r - 3), borderColor: line }]}>
        <View style={{ position: 'absolute', width: d, height: d, borderWidth: 1.5, borderColor: line, transform: [{ rotate: '45deg' }] }} />
        <View style={{ position: 'absolute', width: d * 0.5, height: d * 0.5, backgroundColor: line, transform: [{ rotate: '45deg' }] }} />
        <View style={{ position: 'absolute', width: d * 0.18, height: d * 0.18, borderRadius: d, backgroundColor: GOLD }} />
      </View>
    </View>
  );
});

/* --------------------------------- card ----------------------------------- */

export type CardViewProps = {
  card: Card;
  faceUp: boolean;
  w: number;
  h: number;
  z: number;
  pos: Animated.ValueXY;
  /** 'sel' = tap-selected (lifted + outline), 'hint' = suggested source card. */
  mark: 'none' | 'sel' | 'hint';
  buried: boolean;
  lifted: boolean;
  dark: boolean;
};

/**
 * One absolutely-positioned card. Position lives in `pos` (driven by the board with the native driver),
 * so moving cards never re-renders this component; only face/z/highlight changes do.
 */
export const CardView = memo(function CardView({ card, faceUp, w, h, z, pos, mark, buried, lifted, dark }: CardViewProps) {
  const flip = useRef(new Animated.Value(faceUp ? 1 : 0)).current;
  const prevUp = useRef(faceUp);
  useEffect(() => {
    if (prevUp.current === faceUp) return;
    prevUp.current = faceUp;
    if (faceUp) {
      flip.setValue(0);
      Animated.timing(flip, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    } else {
      flip.setValue(0);
    }
  }, [faceUp, flip]);

  const scaleX = flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.02, 1] });
  const backOpacity = flip.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [1, 1, 0, 0] });
  const faceOpacity = flip.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [0, 0, 1, 1] });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.card,
        { width: w, height: h, zIndex: z, transform: [{ translateX: pos.x }, { translateY: pos.y }, { scaleX }] },
        (lifted || mark === 'sel') && styles.lifted,
      ]}
    >
      {buried ? null : (
        <View style={[StyleSheet.absoluteFill, mark === 'sel' && styles.selLift]}>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: backOpacity }]}>
            <CardBack w={w} dark={dark} />
          </Animated.View>
          {faceUp ? (
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: faceOpacity }]}>
              <CardFace card={card} w={w} h={h} dark={dark} />
            </Animated.View>
          ) : null}
          {mark !== 'none' ? (
            <View
              style={[
                mark === 'sel' ? styles.sel : styles.glow,
                { borderRadius: Math.max(4, Math.round(w * 0.1)) + (mark === 'sel' ? 1 : 2) },
              ]}
            />
          ) : null}
        </View>
      )}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  card: { position: 'absolute', left: 0, top: 0 },
  lifted: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 4 } },
  face: { flex: 1, borderWidth: 1, borderColor: 'rgba(20,24,35,0.28)', overflow: 'hidden' },
  rank: { position: 'absolute', fontWeight: '900', letterSpacing: -0.8 },
  back: { flex: 1, borderWidth: 2, borderColor: '#F4F5FA', overflow: 'hidden' },
  backInner: { flex: 1, margin: 3, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  /** Hint: warm outline on the suggested source card only. */
  glow: { position: 'absolute', left: -3, top: -3, right: -3, bottom: -3, borderWidth: 3, borderColor: '#FFC800' },
  /** Tap selection: the card/run lifts a few px with a crisp sky outline. */
  sel: { position: 'absolute', left: -2, top: -2, right: -2, bottom: -2, borderWidth: 2.5, borderColor: '#5CC8FF' },
  selLift: { transform: [{ translateY: -4 }] },
});
