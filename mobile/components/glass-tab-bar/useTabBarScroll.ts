import { useAnimatedScrollHandler, useSharedValue, withSpring } from 'react-native-reanimated';
import { COLLAPSE_SPRING, useTabBarContext } from './TabBarContext';

const HYSTERESIS_PX = 24;
const TOP_EXPAND_THRESHOLD = 8;

export function useTabBarScroll() {
  const { scrollY, collapseProgress, expand } = useTabBarContext();
  const lastY = useSharedValue(0);
  const accumDelta = useSharedValue(0);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = Math.max(0, event.contentOffset.y);
      const dy = y - lastY.value;
      lastY.value = y;
      scrollY.value = y;

      if (y <= TOP_EXPAND_THRESHOLD) {
        accumDelta.value = 0;
        if (collapseProgress.value !== 0) {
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

  return { scrollHandler, scrollY, collapseProgress, expand };
}
