import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { GameMeta } from './catalog';

/** Media-first card artwork: gradient, soft bokeh shapes and a big emoji "hero". */
export function CardArt({ game, height, emojiSize = 56 }: { game: GameMeta; height: number; emojiSize?: number }) {
  const [a, b] = game.gradient;
  const gid = `g-${game.id}-${height}`;
  return (
    <View style={{ height, overflow: 'hidden' }}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor={a} />
            <Stop offset="1" stopColor={b} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gid})`} />
        <Circle cx="88" cy="12" r="22" fill="#fff" opacity={0.12} />
        <Circle cx="8" cy="92" r="26" fill="#fff" opacity={0.1} />
        <Circle cx="70" cy="80" r="9" fill="#fff" opacity={0.12} />
        <Circle cx="22" cy="18" r="5" fill="#fff" opacity={0.18} />
      </Svg>
      <View style={styles.center}>
        <Text style={{ fontSize: emojiSize, textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 4 } }}>
          {game.emoji}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
});
