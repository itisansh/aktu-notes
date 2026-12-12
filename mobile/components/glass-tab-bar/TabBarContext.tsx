import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { useSharedValue, withSpring } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

export const COLLAPSE_SPRING = { damping: 18, stiffness: 190, mass: 0.9 } as const;

export interface TabBarContextValue {
  collapseProgress: SharedValue<number>;
  expand: (immediate?: boolean) => void;
}

const TabBarContext = createContext<TabBarContextValue | null>(null);

export function TabBarProvider({ children }: { children: React.ReactNode }) {
  const collapseProgress = useSharedValue(0);

  const expand = useCallback((immediate = false) => {
    collapseProgress.value = immediate ? 0 : withSpring(0, COLLAPSE_SPRING);
  }, [collapseProgress]);

  const value = useMemo(
    () => ({ collapseProgress, expand }),
    [collapseProgress, expand]
  );

  return <TabBarContext.Provider value={value}>{children}</TabBarContext.Provider>;
}

export function useTabBarContext(): TabBarContextValue {
  const ctx = useContext(TabBarContext);
  if (!ctx) {
    throw new Error('useTabBarContext must be used inside TabBarProvider.');
  }
  return ctx;
}
