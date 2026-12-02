import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setMuted, useMuted, useThemeMode } from '@/storage/store';
import { haptics } from './haptics';
import { playSound } from './sound';
import { colors, lipOf, radius, type } from './theme';

/* ------------------------------------------------------------------------- */
/* PressableScale — springy squish for any tappable surface                   */
/* ------------------------------------------------------------------------- */

export function PressableScale({
  children,
  onPress,
  disabled,
  style,
  scaleTo = 0.95,
  haptic = 'light',
  accessibilityLabel,
  containerStyle,
}: {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Style for the outer touch target (e.g. `flex: 1` so the button fills a row). */
  containerStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: 'light' | 'select' | 'none';
  accessibilityLabel?: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) =>
    Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: v === 1 ? 10 : 0 }).start();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      style={containerStyle}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
      onPress={() => {
        if (haptic === 'light') haptics.light();
        else if (haptic === 'select') haptics.select();
        onPress?.();
      }}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------------- */
/* ChunkyButton — Duolingo-style 3D button that physically presses down      */
/* ------------------------------------------------------------------------- */

export function ChunkyButton({
  label,
  onPress,
  color = colors.green,
  textColor = '#fff',
  disabled,
  size = 'md',
  icon,
  style,
  sound = 'tap',
}: {
  label: string;
  onPress: () => void;
  color?: string;
  textColor?: string;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg';
  icon?: string;
  style?: StyleProp<ViewStyle>;
  sound?: 'tap' | 'none';
}) {
  const [pressed, setPressed] = useState(false);
  const bg = disabled ? colors.gray : color;
  const lip = lipOf(bg);
  const depth = size === 'sm' ? 3 : 5;
  const padV = size === 'sm' ? 8 : size === 'lg' ? 16 : 13;
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 18 : 16;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        haptics.light();
        if (sound === 'tap') playSound('tap');
        onPress();
      }}
      style={[
        {
          borderRadius: radius.md,
          backgroundColor: lip,
          paddingBottom: pressed ? 0 : depth,
          marginTop: pressed ? depth : 0,
        },
        style,
      ]}
    >
      <View style={[styles.chunkyFace, { backgroundColor: bg, paddingVertical: padV }]}>
        {icon ? <Text style={{ fontSize: fontSize + 2, marginRight: 6 }}>{icon}</Text> : null}
        <Text
          numberOfLines={1}
          style={{ color: disabled ? colors.muted : textColor, fontSize, fontWeight: '900', letterSpacing: 0.6 }}
        >
          {label.toUpperCase()}
        </Text>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------------- */
/* Tag chip — Reddit-like community/category label                           */
/* ------------------------------------------------------------------------- */

export function Tag({ label, color = colors.inkSoft, bg = 'rgba(127,137,160,0.16)' }: { label: string; color?: string; bg?: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <Text style={[type.micro, { color }]}>{label}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------------- */
/* Round icon button used in headers                                         */
/* ------------------------------------------------------------------------- */

export function IconPill({
  glyph,
  onPress,
  label,
  dark,
}: {
  glyph: string;
  onPress: () => void;
  label: string;
  dark?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={label}
      style={[styles.iconPill, { backgroundColor: colors.card, borderColor: colors.line }, dark && { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.18)' }]}
    >
      <Text style={{ fontSize: 16, color: dark ? '#fff' : colors.ink, fontWeight: '900' }}>{glyph}</Text>
    </PressableScale>
  );
}

export function MuteToggle({ dark }: { dark?: boolean }) {
  const muted = useMuted();
  return (
    <IconPill
      dark={dark}
      glyph={muted ? '🔇' : '🔊'}
      label={muted ? 'Unmute sounds' : 'Mute sounds'}
      onPress={() => {
        setMuted(!muted);
        haptics.select();
      }}
    />
  );
}

/* ------------------------------------------------------------------------- */
/* GameHeader — single back pill, title, mute toggle, optional extras        */
/* ------------------------------------------------------------------------- */

export type GameHelp = {
  title: string;
  /** Short one-line goal shown under the title. */
  goal: string;
  steps: { icon: string; text: string }[];
};

/**
 * Instruction sheet shown from the header "?" button. Uses a native Modal so it
 * covers the whole screen regardless of where the header sits in the tree.
 */
export function HelpModal({ help, visible, onClose }: { help: GameHelp; visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[styles.helpScrim, { backgroundColor: colors.scrim }]} onPress={onClose} accessibilityLabel="Close instructions">
        <Pressable style={[styles.helpCard, { backgroundColor: colors.card }]} onPress={() => {}}>
          <Text style={[type.title, { color: colors.ink, textAlign: 'center' }]}>{help.title}</Text>
          <Text style={[type.body, { color: colors.inkSoft, textAlign: 'center', marginTop: 4 }]}>{help.goal}</Text>
          <ScrollView style={{ maxHeight: 380, marginTop: 14 }} contentContainerStyle={{ gap: 10 }}>
            {help.steps.map((s, i) => (
              <View key={i} style={styles.helpRow}>
                <View style={[styles.helpIcon, { backgroundColor: colors.surface, borderColor: colors.line }]}>
                  <Text style={{ fontSize: 20 }}>{s.icon}</Text>
                </View>
                <Text style={{ flex: 1, color: colors.ink, fontSize: 15, fontWeight: '600', lineHeight: 20 }}>{s.text}</Text>
              </View>
            ))}
          </ScrollView>
          <ChunkyButton label="Got it" onPress={onClose} style={{ marginTop: 16, alignSelf: 'stretch' }} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function GameHeader({
  title,
  subtitle,
  right,
  dark,
  help,
  onHelpToggle,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  dark?: boolean;
  /** When set, a "?" button opens this instruction sheet. */
  help?: GameHelp;
  /** Called with true/false as the help sheet opens/closes, so games can pause. */
  onHelpToggle?: (open: boolean) => void;
}) {
  const router = useRouter();
  const fg = dark ? '#fff' : colors.ink;
  const [helpOpen, setHelpOpen] = useState(false);
  const toggleHelp = (open: boolean) => {
    setHelpOpen(open);
    onHelpToggle?.(open);
  };
  return (
    <View style={styles.header}>
      <PressableScale
        accessibilityLabel="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={[styles.backPill, { backgroundColor: colors.card, borderColor: colors.line }, dark && { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.18)' }]}
      >
        <Text style={{ color: fg, fontSize: 18, fontWeight: '900', marginTop: -2 }}>‹</Text>
        <Text style={{ color: fg, fontSize: 13, fontWeight: '800', marginLeft: 4 }}>Back</Text>
      </PressableScale>
      <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 6 }}>
        <Text numberOfLines={1} style={{ color: fg, fontSize: 17, fontWeight: '900' }}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={{ color: dark ? 'rgba(255,255,255,0.7)' : colors.inkSoft, fontSize: 12, fontWeight: '700' }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, minWidth: 82, justifyContent: 'flex-end' }}>
        {right}
        <MuteToggle dark={dark} />
        {help ? <IconPill dark={dark} glyph="?" label="How to play" onPress={() => toggleHelp(true)} /> : null}
      </View>
      {help ? <HelpModal help={help} visible={helpOpen} onClose={() => toggleHelp(false)} /> : null}
    </View>
  );
}

/* ------------------------------------------------------------------------- */
/* GameScreen — safe-area shell for every game                               */
/* ------------------------------------------------------------------------- */

export function GameScreen({
  children,
  bg = colors.bg,
  header,
  style,
}: {
  children: ReactNode;
  bg?: string;
  header: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  useThemeMode();
  return (
    <View style={{ flex: 1, backgroundColor: bg, paddingTop: insets.top + 4, paddingBottom: Math.max(insets.bottom, 12) }}>
      {header}
      <View style={[{ flex: 1 }, style]}>{children}</View>
    </View>
  );
}

/* ------------------------------------------------------------------------- */
/* ResultOverlay — clear win / fail / retry state                            */
/* ------------------------------------------------------------------------- */

export type ResultAction = { label: string; onPress: () => void; color?: string };

export function ResultOverlay({
  visible,
  kind,
  title,
  message,
  stats,
  primary,
  secondary,
}: {
  visible: boolean;
  kind: 'win' | 'lose';
  title: string;
  message?: string;
  stats?: { label: string; value: string | number }[];
  primary: ResultAction;
  secondary?: ResultAction;
}) {
  const anim = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  // Mount immediately when shown (state adjusted during render, not in an effect).
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      anim.setValue(0);
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 9 }).start();
      if (kind === 'win') {
        haptics.success();
        playSound('win');
      } else {
        haptics.error();
        playSound('lose');
      }
    } else if (mounted) {
      Animated.timing(anim, { toValue: 0, duration: 160, useNativeDriver: true, easing: Easing.in(Easing.quad) }).start(
        () => setMounted(false),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!mounted) return null;
  const accent = kind === 'win' ? colors.green : colors.red;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: anim, backgroundColor: colors.scrim }]}>
      <Animated.View
        style={[
          styles.resultCard,
          { backgroundColor: colors.card },
          {
            transform: [
              { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [260, 0] }) },
              { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
            ],
          },
        ]}
      >
        <View style={[styles.resultBadge, { backgroundColor: accent, borderColor: colors.card }]}>
          <Text style={{ fontSize: 40 }}>{kind === 'win' ? '🏆' : '💥'}</Text>
        </View>
        <Text style={[type.title, { color: accent, textAlign: 'center', marginTop: 8 }]}>{title}</Text>
        {message ? (
          <Text style={[type.body, { color: colors.inkSoft, textAlign: 'center', marginTop: 6 }]}>{message}</Text>
        ) : null}
        {stats?.length ? (
          <View style={styles.statsRow}>
            {stats.map((s) => (
              <View key={s.label} style={[styles.statBox, { borderColor: colors.line }]}>
                <Text style={[type.micro, { color: colors.muted }]}>{s.label.toUpperCase()}</Text>
                <Text style={{ fontSize: 20, fontWeight: '900', color: colors.ink, marginTop: 2 }}>{s.value}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ gap: 10, marginTop: 18, alignSelf: 'stretch' }}>
          <ChunkyButton label={primary.label} color={primary.color ?? accent} onPress={primary.onPress} size="lg" />
          {secondary ? (
            <ChunkyButton
              label={secondary.label}
              color={secondary.color ?? colors.card}
              textColor={colors.inkSoft}
              onPress={secondary.onPress}
            />
          ) : null}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------------- */
/* Toast — transient centered message ("One away!", "Farkle!")               */
/* ------------------------------------------------------------------------- */

export function useToast() {
  const [msg, setMsg] = useState<{ text: string; color: string } | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = (text: string, color: string = '#2B3245', ms = 1300) => {
    if (timer.current) clearTimeout(timer.current);
    setMsg({ text, color });
    anim.setValue(0);
    Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 12 }).start();
    timer.current = setTimeout(() => {
      Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setMsg(null));
    }, ms);
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const node = msg ? (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        {
          backgroundColor: msg.color,
          opacity: anim,
          transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
        },
      ]}
    >
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>{msg.text}</Text>
    </Animated.View>
  ) : null;

  return { show, node };
}

/* ------------------------------------------------------------------------- */
/* Level picker strip — horizontal "stories" of levels                       */
/* ------------------------------------------------------------------------- */

export function LevelDots({
  count,
  current,
  unlocked,
  onPick,
  accent = colors.green,
  dark,
}: {
  count: number;
  current: number;
  unlocked: number;
  onPick: (i: number) => void;
  accent?: string;
  dark?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12 }}>
      {Array.from({ length: count }, (_, i) => {
        const locked = i > unlocked;
        const active = i === current;
        return (
          <PressableScale
            key={i}
            disabled={locked}
            haptic="select"
            onPress={() => onPick(i)}
            accessibilityLabel={`Level ${i + 1}${locked ? ' locked' : ''}`}
            style={[
              styles.levelDot,
              {
                backgroundColor: active ? accent : locked ? (dark ? 'rgba(255,255,255,0.08)' : colors.line) : dark ? 'rgba(255,255,255,0.2)' : colors.card,
                borderColor: active ? lipOf(accent) : dark ? 'rgba(255,255,255,0.15)' : colors.line,
              },
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: '900', color: active ? '#fff' : locked ? colors.muted : dark ? '#fff' : colors.ink }}>
              {locked ? '🔒' : i + 1}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chunkyFace: {
    borderRadius: radius.md,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  iconPill: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 8, minHeight: 48 },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    borderWidth: 2,
    minWidth: 82,
  },
  scrim: { justifyContent: 'flex-end', padding: 14, zIndex: 100 },
  resultCard: {
    borderRadius: radius.xl,
    padding: 22,
    paddingTop: 44,
    alignItems: 'center',
    marginBottom: 10,
  },
  resultBadge: {
    position: 'absolute',
    top: -38,
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 5,
  },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  statBox: {
    flex: 1,
    borderWidth: 2,
    borderRadius: radius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    top: '40%',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: radius.pill,
    zIndex: 90,
  },
  helpScrim: { flex: 1, justifyContent: 'center', padding: 18 },
  helpCard: { borderRadius: radius.xl, padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' },
  helpRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  helpIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  levelDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
});
