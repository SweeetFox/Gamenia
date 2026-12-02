import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '@/design/components';
import { haptics } from '@/design/haptics';
import { ThemeToggle, ToggleSwitch, VersionLabel } from '@/design/settings-ui';
import { colors, radius, type } from '@/design/theme';
import { setSettings, updateProfile, useProfile, useSave, useThemeMode, type SaveState } from '@/storage/store';
import { AVATARS, avatarById } from './avatars';
import { computeStats } from './stats';

const selectGames = (s: SaveState) => s.games;
const selectSettings = (s: SaveState) => s.settings;

/** Player profile: nickname, avatar badge, stats aggregated from local saves, and app settings. */
export function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  useThemeMode();
  const profile = useProfile();
  const settings = useSave(selectSettings);
  const games = useSave(selectGames);
  const stats = computeStats(games);
  const avatar = avatarById(profile.avatar);
  const pad = 16;
  const inner = Math.min(width, 520) - pad * 2;
  const avCols = 6;
  const avSize = Math.floor((inner - 40 - (avCols - 1) * 8) / avCols);

  const statTiles: { icon: string; value: string; label: string }[] = [
    { icon: '✅', value: `${stats.levelsCleared}`, label: `of ${stats.levelsTotal} levels` },
    { icon: '⭐', value: `${stats.stars}`, label: `of ${stats.starsTotal} stars` },
    { icon: '🏆', value: `${stats.wins}`, label: 'wins' },
    { icon: '🎮', value: `${stats.plays}`, label: 'games played' },
    { icon: '🔥', value: `${profile.streak}`, label: profile.streak === 1 ? 'day streak' : 'days streak' },
    { icon: '📅', value: `${profile.sessions}`, label: 'sessions' },
  ];

  const card = [styles.card, { backgroundColor: colors.card, borderColor: colors.line }];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + 4, paddingBottom: insets.bottom + 28, width: '100%', maxWidth: 520, alignSelf: 'center' }}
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
          <Text style={[type.h2, { color: colors.ink }]}>Profile</Text>
          <View style={{ minWidth: 82 }} />
        </View>

        {/* Identity */}
        <View style={{ paddingHorizontal: pad }}>
          <View style={[card, { alignItems: 'center', paddingTop: 20 }]}>
            <View style={[styles.bigAvatar, { backgroundColor: avatar.color, borderColor: colors.card }]}>
              <Text style={{ fontSize: 52 }}>{avatar.emoji}</Text>
            </View>
            <TextInput
              value={profile.nickname}
              onChangeText={(t) => updateProfile({ nickname: t.slice(0, 16) })}
              onEndEditing={() => updateProfile({ nickname: profile.nickname.trim() || 'Player' })}
              maxLength={16}
              placeholder="Nickname"
              placeholderTextColor={colors.muted}
              accessibilityLabel="Nickname"
              returnKeyType="done"
              autoCorrect={false}
              style={[styles.nameInput, { color: colors.ink, backgroundColor: colors.surface, borderColor: colors.line }]}
            />
            <Text style={[type.small, { color: colors.muted, marginTop: 6 }]}>Tap the name to edit · pick a badge</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14, justifyContent: 'center' }}>
              {AVATARS.map((a) => {
                const active = a.id === avatar.id;
                return (
                  <PressableScale
                    key={a.id}
                    haptic="select"
                    scaleTo={0.88}
                    accessibilityLabel={`${a.label} badge${active ? ', selected' : ''}`}
                    onPress={() => updateProfile({ avatar: a.id })}
                    style={[
                      styles.avatarChip,
                      {
                        width: avSize,
                        height: avSize,
                        borderRadius: avSize / 2,
                        backgroundColor: active ? a.color : colors.surface,
                        borderColor: active ? colors.ink : colors.line,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: avSize * 0.5 }}>{a.emoji}</Text>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        </View>

        {/* Stats */}
        <Text style={[type.micro, styles.section, { color: colors.muted }]}>YOUR STATS</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: pad }}>
          {statTiles.map((s) => (
            <View key={s.label} style={[card, styles.statTile, { width: (inner - 20) / 3 }]}>
              <Text style={{ fontSize: 18 }}>{s.icon}</Text>
              <Text style={{ fontSize: 22, fontWeight: '900', color: colors.ink, marginTop: 2 }}>{s.value}</Text>
              <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: colors.inkSoft }}>
                {s.label}
              </Text>
            </View>
          ))}
        </View>
        <View style={[styles.row, { paddingHorizontal: pad, marginTop: 8, gap: 6 }]}>
          <Text style={[type.small, { color: colors.muted }]}>
            Best streak {profile.bestStreak} {profile.bestStreak === 1 ? 'day' : 'days'} · {stats.gamesTried} games tried
          </Text>
        </View>

        {/* Favorites */}
        <Text style={[type.micro, styles.section, { color: colors.muted }]}>FAVORITE GAMES</Text>
        <View style={{ paddingHorizontal: pad }}>
          <View style={card}>
            {stats.favorites.length === 0 ? (
              <Text style={[type.body, { color: colors.inkSoft, padding: 16, textAlign: 'center' }]}>Play a few games to see your favorites here.</Text>
            ) : (
              stats.favorites.slice(0, 3).map((f, i) => (
                <PressableScale
                  key={f.game.id}
                  haptic="select"
                  accessibilityLabel={`Open ${f.game.title}`}
                  onPress={() =>
                    f.game.levels
                      ? router.push({ pathname: '/levels/[id]', params: { id: f.game.id } })
                      : router.push({ pathname: '/play/[id]', params: { id: f.game.id } })
                  }
                  style={[styles.favRow, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}
                >
                  <Text style={{ width: 22, fontWeight: '900', color: colors.muted }}>{i + 1}</Text>
                  <View style={[styles.favIcon, { backgroundColor: f.game.gradient[1] }]}>
                    <Text style={{ fontSize: 20 }}>{f.game.emoji}</Text>
                  </View>
                  <Text numberOfLines={1} style={{ flex: 1, fontWeight: '800', fontSize: 15, color: colors.ink }}>
                    {f.game.title}
                  </Text>
                  <Text style={{ fontWeight: '800', fontSize: 12, color: colors.inkSoft }}>
                    {f.plays} {f.plays === 1 ? 'play' : 'plays'}
                  </Text>
                </PressableScale>
              ))
            )}
          </View>
        </View>

        {/* Settings */}
        <Text style={[type.micro, styles.section, { color: colors.muted }]}>SETTINGS</Text>
        <View style={{ paddingHorizontal: pad }}>
          <View style={card}>
            <SettingRow icon="🌗" label="Theme" hint="Light or Dark look">
              <ThemeToggle showLabel />
            </SettingRow>
            <SettingRow icon="🔊" label="Sound" hint="Effects and jingles" divider>
              <ToggleSwitch value={!settings.muted} onChange={(v) => setSettings({ muted: !v })} label={settings.muted ? 'Turn sound on' : 'Turn sound off'} />
            </SettingRow>
            <SettingRow icon="📳" label="Haptics" hint="Vibration feedback" divider>
              <ToggleSwitch
                value={settings.haptics}
                onChange={(v) => {
                  setSettings({ haptics: v });
                  if (v) haptics.medium();
                }}
                label={settings.haptics ? 'Turn haptics off' : 'Turn haptics on'}
              />
            </SettingRow>
          </View>
        </View>

        <View style={{ alignItems: 'center', marginTop: 22 }}>
          <Text style={{ fontSize: 22, fontWeight: '900', color: colors.green, letterSpacing: -0.5, opacity: 0.8 }}>gamenia</Text>
          <VersionLabel style={{ marginTop: 2 }} />
        </View>
      </ScrollView>
    </View>
  );
}

function SettingRow({ icon, label, hint, divider, children }: { icon: string; label: string; hint: string; divider?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.settingRow, divider && { borderTopWidth: 1, borderTopColor: colors.line }]}>
      <Text style={{ fontSize: 20, width: 30 }}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', fontSize: 15, color: colors.ink }}>{label}</Text>
        <Text style={{ fontWeight: '600', fontSize: 12, color: colors.muted }}>{hint}</Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  backPill: { flexDirection: 'row', alignItems: 'center', height: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 2, minWidth: 82 },
  card: { borderRadius: radius.lg, borderWidth: 2, borderBottomWidth: 5, padding: 14, overflow: 'hidden' },
  bigAvatar: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 4 },
  nameInput: {
    marginTop: 14,
    minWidth: 200,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '900',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 2,
  },
  avatarChip: { alignItems: 'center', justifyContent: 'center', borderWidth: 3 },
  section: { paddingHorizontal: 16, marginTop: 22, marginBottom: 10 },
  statTile: { alignItems: 'center', paddingVertical: 12, paddingHorizontal: 6 },
  favRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  favIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
});
