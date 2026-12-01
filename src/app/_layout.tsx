import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { colors } from '@/design/theme';
import { loadSave, useLoaded } from '@/storage/store';

export default function RootLayout() {
  const loaded = useLoaded();
  useEffect(() => {
    loadSave();
  }, []);

  // The save is a tiny local JSON blob; waiting a few ms avoids flashing "level 1" before progress loads.
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="play/[id]" options={{ animation: 'slide_from_right' }} />
      </Stack>
    </>
  );
}
