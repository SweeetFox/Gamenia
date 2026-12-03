import Constants from 'expo-constants';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { setThemeSetting, useThemeMode } from '@/storage/store';
import { haptics } from './haptics';
import { colors } from './theme';

/** App version from app.json (`expo.version`), e.g. "v1.1.0". */
export const APP_VERSION = `v${Constants.expoConfig?.version ?? '1.1.0'}`;

/** Tiny, low-contrast version label for corners. */
export function VersionLabel({ style }: { style?: StyleProp<TextStyle> }) {
  useThemeMode();
  return (
    <Text accessibilityLabel={`App version ${APP_VERSION}`} style={[{ fontSize: 9, fontWeight: '700', color: colors.muted, opacity: 0.6, letterSpacing: 0.4 }, style]}>
      {APP_VERSION}
    </Text>
  );
}

/**
 * Crisp sliding switch. `value` drives a spring; the knob carries an optional glyph per state.
 */
export function ToggleSwitch({
  value,
  onChange,
  label,
  onColor = colors.green,
  offGlyph,
  onGlyph,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
  onColor?: string;
  offGlyph?: string;
  onGlyph?: string;
}) {
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(anim, { toValue: value ? 1 : 0, useNativeDriver: false, speed: 22, bounciness: 8 }).start();
  }, [anim, value]);
  const W = 56;
  const K = 26;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={8}
      onPress={() => {
        haptics.select();
        onChange(!value);
      }}
    >
      <Animated.View
        style={[
          styles.track,
          {
            width: W,
            backgroundColor: anim.interpolate({ inputRange: [0, 1], outputRange: [colors.gray, onColor] }),
          },
        ]}
      >
        <Animated.View
          style={[
            styles.knob,
            { width: K, height: K, borderRadius: K / 2, transform: [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [3, W - K - 3] }) }] },
          ]}
        >
          {offGlyph || onGlyph ? <Text style={{ fontSize: 13 }}>{value ? onGlyph : offGlyph}</Text> : null}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

/** Light/Dark switch bound to the persisted theme setting (Light is the default). */
export function ThemeToggle({ showLabel }: { showLabel?: boolean }) {
  const mode = useThemeMode();
  const dark = mode === 'dark';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {showLabel ? <Text style={{ color: colors.inkSoft, fontWeight: '800', fontSize: 13 }}>{dark ? 'Dark' : 'Light'}</Text> : null}
      <ToggleSwitch
        value={dark}
        onChange={(v) => setThemeSetting(v ? 'dark' : 'light')}
        label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
        onColor="#3A3FBF"
        offGlyph="☀️"
        onGlyph="🌙"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 32, borderRadius: 16, justifyContent: 'center' },
  knob: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
