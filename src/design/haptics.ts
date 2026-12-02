import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { getState } from '@/storage/store';

/**
 * Thin wrapper around expo-haptics (UIImpactFeedbackGenerator / UINotificationFeedbackGenerator on iOS).
 * Never throws and is a no-op on web so game code can call it freely.
 */
const enabled = Platform.OS === 'ios' || Platform.OS === 'android';
const safe = (fn: () => Promise<void>) => {
  if (!enabled || !getState().settings.haptics) return;
  fn().catch(() => {});
};

export const haptics = {
  /** Lightest tick — selection changes, toggles. */
  select: () => safe(() => Haptics.selectionAsync()),
  light: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  medium: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  heavy: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  rigid: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid)),
  soft: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
