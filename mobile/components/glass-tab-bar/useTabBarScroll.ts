import { useCallback, useRef, useState } from 'react';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { useAnimatedScrollHandler, useSharedValue, withSpring } from 'react-native-reanimated';
import { COLLAPSE_SPRING, useTabBarContext } from './TabBarContext';
import { hasVerticalOverflow, resolveStationarySwipe } from './scroll-geometry';

const HYSTERESIS_PX = 24;
const TOP_EXPAND_THRESHOLD = 8;

export function useScrollViewport() {
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => setViewport(event.nativeEvent.layout.height), []);
  const onContentSizeChange = useCallback((_width: number, height: number) => setContent(height), []);
  return { onLayout, onContentSizeChange, scrollEnabled: hasVerticalOverflow(viewport, content) };
}

export function useTabBarScroll() {
  const { collapseProgress, expand } = useTabBarContext();
  const lastY = useSharedValue(0);
  const accumDelta = useSharedValue(0);
  const dragging = useSharedValue(false);
  const endedDragAt = useSharedValue(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const stopScrollTracking = useCallback(() => {
    dragging.value = false;
    endedDragAt.value = 0;
    accumDelta.value = 0;
    touchStart.current = null;
  }, [dragging, endedDragAt, accumDelta]);

  const collapse = useCallback(() => {
    stopScrollTracking();
    collapseProgress.value = withSpring(1, COLLAPSE_SPRING);
  }, [collapseProgress, stopScrollTracking]);

  const scrollHandler = useAnimatedScrollHandler({
    onBeginDrag: (event) => {
      lastY.value = Math.max(0, event.contentOffset.y);
      accumDelta.value = 0;
      dragging.value = true;
      endedDragAt.value = 0;
    },
    onEndDrag: () => {
      dragging.value = false;
      endedDragAt.value = Date.now();
    },
    onMomentumBegin: () => {
      dragging.value = endedDragAt.value > 0 && Date.now() - endedDragAt.value < 200;
      endedDragAt.value = 0;
    },
    onMomentumEnd: () => {
      dragging.value = false;
      endedDragAt.value = 0;
    },
    onScroll: (event) => {
      const y = Math.max(0, event.contentOffset.y);
      const prevY = lastY.value;
      const dy = y - prevY;
      lastY.value = y;
      if (!dragging.value) return;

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

  const handleTouchStart = useCallback((event: GestureResponderEvent) => {
    const { touches, pageX, pageY } = event.nativeEvent;
    touchStart.current = touches.length === 1 ? { x: pageX, y: pageY } : null;
  }, []);

  const handleTouchMove = useCallback(
    (event: GestureResponderEvent) => {
      const start = touchStart.current;
      if (!start) return;
      const { touches, pageX, pageY } = event.nativeEvent;
      const direction = touches.length === 1 ? resolveStationarySwipe(pageX - start.x, pageY - start.y) : 'ignore';
      if (!direction) return;
      touchStart.current = null;
      if (direction === 'collapse') collapse();
      if (direction === 'expand') expand();
    },
    [collapse, expand]
  );

  const handleTouchEnd = useCallback(() => {
    touchStart.current = null;
  }, []);

  return {
    scrollHandler,
    expand,
    collapse,
    stopScrollTracking,
    stationaryHandlers: { onTouchStart: handleTouchStart, onTouchMove: handleTouchMove, onTouchEnd: handleTouchEnd, onTouchCancel: handleTouchEnd }
  };
}
