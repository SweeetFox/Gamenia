import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconPill, MuteToggle, PressableScale, HelpModal } from '@/design/components';
import { haptics } from '@/design/haptics';
import { colors, lipOf, radius, type } from '@/design/theme';
import { HELP } from '@/games/help';
import { levelStars, useProgress, useThemeMode } from '@/storage/store';
import { useState } from 'react';
import { CardArt } from './CardArt';
import type { GameMeta } from './catalog';

/**
 * Level picker shown between the hub and a leveled game. Gameplay only starts
 * when an unlocked level is tapped.
 */
export function LevelSelectScreen({ game }: { game: GameMeta }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const progress = useProgress(game.id);
  const [help, setHelp] = useState(false);
  useThemeMode(); // re-render on Light/Dark switch
  const total = game.levels ?? 1;
  // progress.level = highest unlocked index; everything below it has been beaten.
  const unlocked = Math.min(progress.level, total - 1);
  const cleared = Math.min(progress.level, total);
  const starTotal = Array.from({ length: total }, (_, i) => levelStars(progress, i)).reduce((a, b) => a + b, 0);

  const pad = 16;
  // Bigger level counts get a denser grid so 20–25 levels fit without endless scrolling.
  const cols = total > 16 ? 5 : 4;
  const gap = total > 16 ? 10 : 12;
  const tile = (Math.min(width, 520) - pad * 2 - gap * (cols - 1)) / cols;
  const accent = game.gradient[1];

  const play = (level: number) => {
    router.push({ pathname: '/play/[id]', params: { id: game.id, level: String(level) } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 4, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: 520, alignSelf: 'center' }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.row, { paddingHorizontal: 12, paddingBottom: 8, justifyContent: 'space-between' }]}>
          <PressableScale
            accessibilityLabel="Back to games"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={[styles.backPill, { backgroundColor: colors.card, borderColor: colors.line }]}
          >
            <Text style={{ color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: -2 }}>‹</Text>
            <Text style={{ color: colors.ink, fontSize: 13, fontWeight: '800', marginLeft: 4 }}>Games</Text>
          </PressableScale>
          <View style={[styles.row, { gap: 6 }]}>
            <MuteToggle />
            <IconPill glyph="?" label="How to play" onPress={() => setHelp(true)} />
          </View>
        </View>

        <View style={{ paddingHorizontal: pad }}>
          <View style={[styles.banner, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <CardArt game={game} height={130} emojiSize={64} />
            <View style={{ padding: 14 }}>
              <Text style={[type.title, { color: colors.ink }]}>{game.title}</Text>
              <Text style={[type.body, { color: colors.inkSoft, marginTop: 2 }]}>{game.tagline}</Text>
              <View style={[styles.row, { marginTop: 12, gap: 10 }]}>
                <View style={[styles.statChip, { borderColor: accent }]}>
                  <Text style={[styles.statText, { color: accent }]}>
                    ✔ {cleared}/{total} cleared
                  </Text>
                </View>
                <View style={[styles.statChip, { borderColor: colors.yellow }]}>
                  <Text style={[styles.statText, { color: '#B88400' }]}>
                    ★ {starTotal}/{total * 3}
                  </Text>
                </View>
              </View>
              <View style={[styles.track, { backgroundColor: colors.line }]}>
                <View style={[styles.fill, { width: `${Math.max(3, (cleared / total) * 100)}%`, backgroundColor: accent }]} />
              </View>
            </View>
          </View>
        </View>

        <Text style={[type.micro, { color: colors.muted, paddingHorizontal: pad, marginTop: 20, marginBottom: 10 }]}>
          CHOOSE A LEVEL
        </Text>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, paddingHorizontal: pad }}>
          {Array.from({ length: total }, (_, i) => {
            const locked = i > unlocked;
            // Older saves capped `level` at the last index, so a starred final level also counts as cleared.
            const done = i < cleared || levelStars(progress, i) > 0;
            const current = i === unlocked && !done;
            const stars = levelStars(progress, i) || (done ? 1 : 0);
            const bg = locked ? colors.line : current ? accent : colors.card;
            return (
              <PressableScale
                key={i}
                disabled={locked}
                haptic="none"
                scaleTo={0.9}
                onPress={() => {
                  haptics.select();
                  play(i);
                }}
                accessibilityLabel={`Level ${i + 1}${locked ? ', locked' : done ? `, cleared, ${stars} stars` : ''}`}
                style={[
                  styles.tile,
                  {
                    width: tile,
                    height: tile * 1.08,
                    backgroundColor: bg,
                    borderColor: locked ? colors.line : current ? lipOf(accent) : colors.line,
                  },
                ]}
              >
                {locked ? (
                  <Text style={{ fontSize: 22, opacity: 0.6 }}>🔒</Text>
                ) : (
                  <>
                    <Text style={{ fontSize: tile * 0.34, fontWeight: '900', color: current ? '#fff' : colors.ink }}>{i + 1}</Text>
                    {current ? (
                      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 10, marginTop: 2 }}>▶ PLAY</Text>
                    ) : (
                      <View style={[styles.row, { marginTop: 2 }]}>
                        {[0, 1, 2].map((s) => (
                          <Text key={s} style={{ fontSize: 13, color: s < stars ? colors.yellow : colors.line }}>
                            ★
                          </Text>
                        ))}
                      </View>
                    )}
                  </>
                )}
              </PressableScale>
            );
          })}
        </View>
      </ScrollView>
      <HelpModal help={HELP[game.id]} visible={help} onClose={() => setHelp(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    borderWidth: 2,
  },
  banner: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 2,
    borderBottomWidth: 5,
  },
  statChip: { borderWidth: 2, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  statText: { fontWeight: '900', fontSize: 12 },
  track: { height: 8, borderRadius: 4, marginTop: 12, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  tile: {
    borderRadius: radius.md,
    borderWidth: 2,
    borderBottomWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
