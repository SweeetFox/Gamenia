import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale, Tag } from '@/design/components';
import { ThemeToggle, VersionLabel } from '@/design/settings-ui';
import { colors, radius, type } from '@/design/theme';
import { useProfile, useSave, useThemeMode, type GameProgress, type SaveState } from '@/storage/store';
import { avatarById } from './avatars';
import { CardArt } from './CardArt';
import { ALL_TAGS, GAMES, type GameMeta } from './catalog';

const selectGames = (s: SaveState) => s.games;

function progressLabel(g: GameMeta, p?: GameProgress) {
  if (!p) return 'New';
  if (g.levels) return `Lv ${Math.min(p.level + 1, g.levels)}/${g.levels}`;
  if (g.id === 'farkle' || g.id === 'msolitaire' || g.id === 'klondike') return `${p.wins} wins`;
  if (g.id === 'coinbounce') return p.best ? `Stage ${p.best}` : 'New';
  return p.best ? `Best ${p.best}` : 'New';
}

export function HubScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const saves = useSave(selectGames);
  const [tag, setTag] = useState('all');
  useThemeMode(); // re-render on Light/Dark switch
  const profile = useProfile();
  const avatar = avatarById(profile.avatar);

  // Leveled games open their level picker first; match-based games (Farkle) start directly.
  const open = (g: GameMeta) =>
    g.levels
      ? router.push({ pathname: '/levels/[id]', params: { id: g.id } })
      : router.push({ pathname: '/play/[id]', params: { id: g.id } });

  const totalWins = Object.values(saves).reduce((n, p) => n + (p?.wins ?? 0), 0);
  const filtered = tag === 'all' ? GAMES : GAMES.filter((g) => g.tags.includes(tag));
  const [featured, ...rest] = filtered;
  const gap = 12;
  const pad = 16;
  const colW = (Math.min(width, 520) - pad * 2 - gap) / 2;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, alignSelf: 'center', width: '100%', maxWidth: 520 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Brand bar — no login, no settings clutter */}
        <View style={[styles.row, { paddingHorizontal: pad, justifyContent: 'space-between' }]}>
          <View>
            <Text style={[styles.brand, { color: colors.green }]}>gamenia</Text>
            <Text style={[type.small, { color: colors.inkSoft }]}>{GAMES.length} games · tap to play</Text>
          </View>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={[styles.trophy, { backgroundColor: colors.card, borderColor: colors.line }]}>
              <Text style={{ fontSize: 14 }}>🏆</Text>
              <Text style={{ fontWeight: '900', color: colors.orange, marginLeft: 4 }}>{totalWins}</Text>
            </View>
            <ThemeToggle />
            <PressableScale
              accessibilityLabel={`Profile: ${profile.nickname}`}
              onPress={() => router.push('/profile')}
              scaleTo={0.9}
              style={[styles.profileBtn, { backgroundColor: avatar.color, borderColor: colors.card }]}
            >
              <Text style={{ fontSize: 20 }}>{avatar.emoji}</Text>
            </PressableScale>
          </View>
        </View>

        {/* Community-style tag filters */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: pad, gap: 8, paddingTop: 16, paddingBottom: 14 }}>
          {ALL_TAGS.map((t) => {
            const active = t === tag;
            return (
              <PressableScale
                key={t}
                haptic="select"
                onPress={() => setTag(t)}
                style={[styles.chip, { backgroundColor: colors.card, borderColor: colors.line }, active && { backgroundColor: colors.ink, borderColor: colors.ink }]}
              >
                <Text style={{ fontWeight: '800', fontSize: 13, color: active ? colors.bg : colors.inkSoft }}>
                  {t === 'all' ? 'All games' : `#${t}`}
                </Text>
              </PressableScale>
            );
          })}
        </ScrollView>

        {featured ? (
          <View style={{ paddingHorizontal: pad }}>
            <PressableScale onPress={() => open(featured)} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]} scaleTo={0.97} accessibilityLabel={`Play ${featured.title}`}>
              <CardArt game={featured} height={170} emojiSize={78} />
              <View style={styles.playBadge}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>▶ PLAY</Text>
              </View>
              <View style={{ padding: 14 }}>
                <View style={[styles.row, { justifyContent: 'space-between' }]}>
                  <Text style={[type.title, { color: colors.ink }]}>{featured.title}</Text>
                  <Text style={[type.small, { color: colors.green }]}>{progressLabel(featured, saves[featured.id])}</Text>
                </View>
                <Text style={[type.body, { color: colors.inkSoft, marginTop: 2 }]}>{featured.tagline}</Text>
                <View style={[styles.row, { gap: 6, marginTop: 10 }]}>
                  {featured.tags.map((t) => (
                    <Tag key={t} label={`#${t}`} />
                  ))}
                </View>
              </View>
            </PressableScale>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, paddingHorizontal: pad, marginTop: gap }}>
          {rest.map((g) => {
            const p = saves[g.id];
            const pct = g.levels && p ? Math.min(1, p.level / g.levels) : 0;
            return (
              <PressableScale key={g.id} onPress={() => open(g)} style={[styles.card, { width: colW, backgroundColor: colors.card, borderColor: colors.line }]} scaleTo={0.95} accessibilityLabel={`Play ${g.title}`}>
                <CardArt game={g} height={110} />
                <View style={{ padding: 12 }}>
                  <Text numberOfLines={1} style={[type.h2, { color: colors.ink }]}>{g.title}</Text>
                  <Text numberOfLines={2} style={{ color: colors.inkSoft, fontSize: 12, fontWeight: '600', marginTop: 2, minHeight: 32 }}>
                    {g.tagline}
                  </Text>
                  <View style={[styles.row, { gap: 4, marginTop: 8 }]}>
                    {g.tags.slice(0, 2).map((t) => (
                      <Tag key={t} label={`#${t}`} />
                    ))}
                  </View>
                  {g.levels ? (
                    <View style={[styles.progressTrack, { backgroundColor: colors.line }]}>
                      <View style={[styles.progressFill, { width: `${Math.max(4, pct * 100)}%`, backgroundColor: g.gradient[1] }]} />
                    </View>
                  ) : null}
                  <Text style={[type.small, { color: colors.muted, marginTop: 6 }]}>{progressLabel(g, p)}</Text>
                </View>
              </PressableScale>
            );
          })}
        </View>
        <VersionLabel style={{ alignSelf: 'flex-end', marginTop: 14, marginRight: pad }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  brand: { fontSize: 32, fontWeight: '900', letterSpacing: -1 },
  profileBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 3 },
  trophy: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
  },
  chip: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 2,
    justifyContent: 'center',
  },
  card: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 2,
    borderBottomWidth: 5,
  },
  playBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  progressTrack: { height: 6, borderRadius: 3, marginTop: 10, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
});
