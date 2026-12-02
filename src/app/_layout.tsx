import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { colors } from '@/design/theme';
import { loadSave, useLoaded, useThemeMode } from '@/storage/store';

export default function RootLayout() {
  const loaded = useLoaded();
  // Subscribing here re-renders the navigator chrome (status bar, screen backgrounds) on theme switch.
  const mode = useThemeMode();
  useEffect(() => {
    loadSave();
  }, []);

  // The save is a tiny local JSON blob; waiting a few ms avoids flashing "level 1" before progress loads.
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="profile" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="levels/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="play/[id]" options={{ animation: 'slide_from_right' }} />
      </Stack>
    </>
  );
}
