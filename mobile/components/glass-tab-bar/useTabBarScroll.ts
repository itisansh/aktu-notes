import { useCallback, useRef } from 'react';
import { useAnimatedScrollHandler, useSharedValue, withSpring } from 'react-native-reanimated';
import { COLLAPSE_SPRING, useTabBarContext } from './TabBarContext';

const HYSTERESIS_PX = 24;
const TOP_EXPAND_THRESHOLD = 8;
const TOUCH_GESTURE_PX = 22;

export function useTabBarScroll() {
  const { scrollY, collapseProgress, expand } = useTabBarContext();
  const lastY = useSharedValue(0);
  const accumDelta = useSharedValue(0);
  const touchStartY = useRef<number | null>(null);

  const collapse = useCallback(() => {
    collapseProgress.value = withSpring(1, COLLAPSE_SPRING);
  }, [collapseProgress]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = Math.max(0, event.contentOffset.y);
      const prevY = lastY.value;
      const dy = y - prevY;
      lastY.value = y;
      scrollY.value = y;

      if (y <= TOP_EXPAND_THRESHOLD) {
        accumDelta.value = 0;
        // Only auto-expand when returning from a scrolled offset so touch-drag
        // compaction on non-overflowing screens is not immediately undone at y=0.
        if (prevY > TOP_EXPAND_THRESHOLD && collapseProgress.value !== 0) {
          collapseProgress.value = withSpring(0, COLLAPSE_SPRING);
        }
        return;
      }

      if ((dy > 0 && accumDelta.value < 0) || (dy < 0 && accumDelta.value > 0)) {
        accumDelta.value = dy;
      } else {
        accumDelta.value += dy;
      }

      if (accumDelta.value >= HYSTERESIS_PX && y > HYSTERESIS_PX) {
        accumDelta.value = 0;
        if (collapseProgress.value !== 1) {
          collapseProgress.value = withSpring(1, COLLAPSE_SPRING);
        }
      } else if (accumDelta.value <= -HYSTERESIS_PX) {
        accumDelta.value = 0;
        if (collapseProgress.value !== 0) {
          collapseProgress.value = withSpring(0, COLLAPSE_SPRING);
        }
      }
    }
  });

  const handleTouchStart = useCallback((pageY: number) => {
    touchStartY.current = pageY;
  }, []);

  const handleTouchMove = useCallback(
    (pageY: number) => {
      if (touchStartY.current === null) return;
      const delta = touchStartY.current - pageY;
      if (delta >= TOUCH_GESTURE_PX) {
        touchStartY.current = pageY;
        collapse();
      } else if (delta <= -TOUCH_GESTURE_PX) {
        touchStartY.current = pageY;
        expand();
      }
    },
    [collapse, expand]
  );

  const handleTouchEnd = useCallback(() => {
    touchStartY.current = null;
  }, []);

  return {
    scrollHandler,
    expand,
    collapse,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd
  };
}
