import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EXPANDED_HEIGHT } from '../components/glass-tab-bar/tab-layout';

/**
 * Computes bottom scroll clearance for dock-hosted screens so the floating GlassTabBar
 * never overlaps the last card. Do NOT apply to full-screen modals without a dock.
 */
export function useDockClearance(extra = 24): number {
  const insets = useSafeAreaInsets();
  return EXPANDED_HEIGHT + extra + insets.bottom;
}
