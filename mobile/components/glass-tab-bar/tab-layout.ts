export const BAR_HORIZONTAL_PADDING = 6;
export const COLLAPSE_WIDTH_RATIO = 0.72;
export const EXPANDED_HEIGHT = 72;
export const COLLAPSED_HEIGHT = 56;

function lerp(a: number, b: number, t: number): number {
  'worklet';
  return a + (b - a) * t;
}

export function computeShellWidth(
  fullBarWidth: number,
  collapseProgress: number,
  ratio = COLLAPSE_WIDTH_RATIO
): number {
  'worklet';
  return lerp(fullBarWidth, fullBarWidth * ratio, collapseProgress);
}

function computeFallbackTabCenter(
  pos: number,
  tabCount: number,
  shellWidth: number,
  horizontalPadding = BAR_HORIZONTAL_PADDING
): number {
  'worklet';
  const count = Math.max(1, tabCount);
  const innerW = Math.max(1, shellWidth - horizontalPadding * 2);
  const slotW = innerW / count;
  return horizontalPadding + (pos + 0.5) * slotW;
}

function interpolateTabCenter(
  centers: readonly number[],
  pos: number,
  tabCount: number,
  shellWidth: number,
  horizontalPadding = BAR_HORIZONTAL_PADDING
): number {
  'worklet';
  if (centers.length !== tabCount || tabCount < 1) {
    return computeFallbackTabCenter(pos, tabCount, shellWidth, horizontalPadding);
  }
  // onLayout callbacks can arrive out of order, leaving holes in the array.
  // Never pass an undefined/NaN center into a native animated transform.
  for (let i = 0; i < tabCount; i++) {
    if (!Number.isFinite(centers[i]) || centers[i] <= 0) {
      return computeFallbackTabCenter(pos, tabCount, shellWidth, horizontalPadding);
    }
  }
  const clamped = Math.max(0, Math.min(tabCount - 1, pos));
  const lo = Math.floor(clamped);
  const hi = Math.min(tabCount - 1, Math.ceil(clamped));
  const frac = clamped - lo;
  return lerp(centers[lo], centers[hi], frac);
}

export function computeCapsuleSize(params: {
  tabCount: number;
  fullBarWidth: number;
  collapseProgress: number;
  expandedSlotWidth: number;
  collapsedSlotWidth: number;
}): { capsuleW: number; capsuleH: number } {
  'worklet';
  const {
    tabCount,
    fullBarWidth,
    collapseProgress,
    expandedSlotWidth,
    collapsedSlotWidth
  } = params;

  const count = Math.max(1, tabCount);
  const collapsedBarWidth = fullBarWidth * COLLAPSE_WIDTH_RATIO;
  const fallbackExpandedSlotW = Math.max(40, (fullBarWidth - BAR_HORIZONTAL_PADDING * 2) / count);
  const fallbackCollapsedSlotW = Math.max(36, (collapsedBarWidth - BAR_HORIZONTAL_PADDING * 2) / count);

  const expSlotW = expandedSlotWidth > 0 ? expandedSlotWidth : fallbackExpandedSlotW;
  const colSlotW = collapsedSlotWidth > 0 ? collapsedSlotWidth : fallbackCollapsedSlotW;

  const expandedCapsuleW = Math.max(40, expSlotW - 4);
  const collapsedCapsuleW = Math.min(Math.max(36, colSlotW - 4), 48);
  const capsuleW = lerp(expandedCapsuleW, collapsedCapsuleW, collapseProgress);
  const capsuleH = lerp(EXPANDED_HEIGHT - 12, COLLAPSED_HEIGHT - 12, collapseProgress);

  return { capsuleW, capsuleH };
}

export function computeCapsuleGeometry(params: {
  pos: number;
  tabCount: number;
  fullBarWidth: number;
  collapseProgress: number;
  expandedCenters: readonly number[];
  collapsedCenters: readonly number[];
  expandedSlotWidth: number;
  collapsedSlotWidth: number;
}): { centerX: number; capsuleW: number; capsuleH: number; translateX: number } {
  'worklet';
  const {
    pos,
    tabCount,
    fullBarWidth,
    collapseProgress,
    expandedCenters,
    collapsedCenters,
    expandedSlotWidth,
    collapsedSlotWidth
  } = params;

  const count = Math.max(1, tabCount);
  const collapsedBarWidth = fullBarWidth * COLLAPSE_WIDTH_RATIO;
  const expCenter = interpolateTabCenter(expandedCenters, pos, count, fullBarWidth);
  const colCenter = interpolateTabCenter(collapsedCenters, pos, count, collapsedBarWidth);
  const centerX = lerp(expCenter, colCenter, collapseProgress);
  const { capsuleW, capsuleH } = computeCapsuleSize({
    tabCount: count,
    fullBarWidth,
    collapseProgress,
    expandedSlotWidth,
    collapsedSlotWidth
  });

  return {
    centerX,
    capsuleW,
    capsuleH,
    translateX: centerX - capsuleW / 2
  };
}

export function tabIndexFromX(
  x: number,
  tabCount: number,
  shellWidth: number,
  horizontalPadding = BAR_HORIZONTAL_PADDING
): number {
  'worklet';
  const count = Math.max(1, tabCount);
  const innerW = Math.max(1, shellWidth - horizontalPadding * 2);
  const slotW = innerW / count;
  return Math.max(0, Math.min(count - 1, Math.floor((x - horizontalPadding) / slotW)));
}

export function tabPositionFromX(
  x: number,
  tabCount: number,
  shellWidth: number,
  horizontalPadding = BAR_HORIZONTAL_PADDING
): number {
  'worklet';
  const count = Math.max(1, tabCount);
  const innerW = Math.max(1, shellWidth - horizontalPadding * 2);
  const slotW = innerW / count;
  return Math.max(0, Math.min(count - 1, (x - horizontalPadding) / slotW - 0.5));
}
