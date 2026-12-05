import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { useSharedValue, withSpring } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

export const COLLAPSE_SPRING = { damping: 18, stiffness: 190, mass: 0.9 } as const;

export interface TabBarContextValue {
  scrollY: SharedValue<number>;
  collapseProgress: SharedValue<number>;
  expand: () => void;
  collapse: () => void;
}

const TabBarContext = createContext<TabBarContextValue | null>(null);

export function TabBarProvider({ children }: { children: React.ReactNode }) {
  const scrollY = useSharedValue(0);
  const collapseProgress = useSharedValue(0);

  const expand = useCallback(() => {
    collapseProgress.value = withSpring(0, COLLAPSE_SPRING);
  }, [collapseProgress]);

  const collapse = useCallback(() => {
    collapseProgress.value = withSpring(1, COLLAPSE_SPRING);
  }, [collapseProgress]);

  const value = useMemo(
    () => ({ scrollY, collapseProgress, expand, collapse }),
    [scrollY, collapseProgress, expand, collapse]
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
