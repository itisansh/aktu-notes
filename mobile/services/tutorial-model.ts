export type TutorialTarget = 'notifications' | 'appearance' | 'search' | 'browse' | 'tools' | 'settings';
export type TutorialRect = { x: number; y: number; width: number; height: number };
type Insets = { top: number; right: number; bottom: number; left: number };
export type TutorialArrowLayout = { x1: number; y1: number; x2: number; y2: number };

export interface TutorialBridge {
  prepare: () => readonly TutorialTarget[];
  measure: (target: TutorialTarget, signal: AbortSignal) => Promise<TutorialRect | null>;
  onLayoutChange: (listener: () => void) => () => void;
}

type Step = { title: string; body: string };

export const TUTORIAL_STEPS: Record<TutorialTarget, Step> = {
  notifications: {
    title: 'Notifications',
    body: 'The bell opens both feeds. Official has AKTU circulars, and Developer has app and catalogue updates.'
  },
  appearance: {
    title: 'Appearance',
    body: 'Switch between light and AMOLED dark mode here or in Settings.'
  },
  search: {
    title: 'Search',
    body: 'Find a subject by name or code, or search for notes, handwritten notes and previous-year papers.'
  },
  browse: {
    title: 'Browse Library',
    body: 'Up to two older PYQs per subject are free to view, download and share without signing in. Other PYQs require sign-in. Syllabus and Unit 1 notes are free to read. Notes stay inside the app.'
  },
  tools: {
    title: 'AKTU Tools & Circulars',
    body: 'Open official circulars and results, find university resources, or calculate SGPA and CGPA.'
  },
  settings: {
    title: 'Settings',
    body: 'Tap Settings to log in or create an account. Edit your preferences and avatar here. Hold or double-tap the tab for account options. Replay this guide anytime. Notes stay inside the app; sign in to save them offline.'
  }
};

export function availableTutorialTargets(online: boolean): readonly TutorialTarget[] {
  return online ? ['notifications', 'appearance', 'search', 'browse', 'tools', 'settings'] : ['settings'];
}

export function relativeTutorialRect(target: TutorialRect, frame: TutorialRect): TutorialRect | null {
  const x = Math.max(0, target.x - frame.x);
  const y = Math.max(0, target.y - frame.y);
  const right = Math.min(frame.width, target.x + target.width - frame.x);
  const bottom = Math.min(frame.height, target.y + target.height - frame.y);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

export function tutorialScrollY(target: TutorialRect, viewport: TutorialRect, content: TutorialRect) {
  if (target.height > viewport.height) return Math.max(0, target.y - content.y);
  if (target.y < viewport.y) return Math.max(0, target.y - content.y);
  if (target.y + target.height > viewport.y + viewport.height) {
    return Math.max(0, target.y + target.height - content.y - viewport.height);
  }
  return null;
}

export function tutorialRadius(target: TutorialTarget, rect: TutorialRect) {
  return Math.min(rect.width / 2, rect.height / 2,
    target === 'notifications' || target === 'appearance' || target === 'settings' ? 28 : 18);
}

export function tutorialMaskPath(frame: Pick<TutorialRect, 'width' | 'height'>, spot: TutorialRect, radius: number) {
  const { x, y, width: w, height: h } = spot;
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  return `M0 0H${frame.width}V${frame.height}H0Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

export function tutorialArrowPath(arrow: TutorialArrowLayout) {
  const { x1, y1, x2, y2 } = arrow;
  const distance = Math.max(1, Math.hypot(x2 - x1, y2 - y1));
  const dx = (x2 - x1) / distance, dy = (y2 - y1) / distance;
  const line = `M${x1} ${y1}L${x2} ${y2}`;
  return `${line} M${x2 - dx * 8 + dy * 4} ${y2 - dy * 8 - dx * 4}L${x2} ${y2}L${x2 - dx * 8 - dy * 4} ${y2 - dy * 8 + dx * 4}`;
}

export function tutorialLayout(frame: Pick<TutorialRect, 'width' | 'height'>, insets: Insets, target: TutorialRect | null) {
  const { width, height } = frame;
  const pad = 6;
  const safeLeft = insets.left + 12;
  const safeRight = width - insets.right - 12;
  const safeTop = insets.top + 8;
  const safeBottom = height - insets.bottom - 8;
  const cardWidth = Math.max(1, Math.min(340, safeRight - safeLeft));
  if (!target) {
    return {
      spot: null,
      card: { left: safeLeft + (safeRight - safeLeft - cardWidth) / 2, top: safeTop, width: cardWidth, maxHeight: Math.max(1, safeBottom - safeTop) },
      arrow: null
    };
  }

  const x = Math.max(0, target.x - pad);
  const y = Math.max(0, target.y - pad);
  const right = Math.min(width, target.x + target.width + pad);
  const bottom = Math.min(height, target.y + target.height + pad);
  const spot = { x, y, width: right - x, height: bottom - y };
  const centerX = target.x + target.width / 2;
  const centerY = target.y + target.height / 2;
  const above = y - safeTop;
  const below = safeBottom - bottom;
  const left = x - safeLeft;
  const rightSpace = safeRight - right;
  if (Math.max(above, below) < 140 && Math.max(left, rightSpace) >= 210) {
    const placeOnRight = rightSpace >= left;
    const gap = 18;
    const width = Math.min(cardWidth, (placeOnRight ? rightSpace : left) - gap);
    return {
      spot,
      card: { left: placeOnRight ? right + gap : x - gap - width, top: Math.max(safeTop, centerY - 75), width, maxHeight: safeBottom - Math.max(safeTop, centerY - 75) },
      arrow: {
        x1: centerX, y1: Math.min(safeBottom, target.y + target.height + 12),
        x2: centerX, y2: target.y + target.height - Math.min(3, target.height / 2)
      }
    };
  }

  const placeBelow = below >= above;
  const space = placeBelow ? below : above;
  const gap = space >= 150 ? 22 : 10;
  const cardLeft = Math.min(Math.max(safeLeft, centerX - cardWidth / 2), safeRight - cardWidth);
  return {
    spot,
    card: {
      left: cardLeft,
      ...(placeBelow ? { top: bottom + gap } : { bottom: height - y + gap }),
      width: cardWidth,
      maxHeight: Math.max(1, space - gap)
    },
    arrow: {
      x1: centerX,
      y1: Math.min(safeBottom, target.y + target.height + 12),
      x2: centerX,
      y2: target.y + target.height - Math.min(3, target.height / 2)
    }
  };
}

export function tutorialNavigation(index: number, count: number, action: 'next' | 'previous' | 'skip', ready: boolean, locked: boolean) {
  if (action === 'skip') return 'finished';
  if (locked || !ready) return null;
  if (action === 'previous') return index > 0 ? index - 1 : null;
  return index === count - 1 ? 'finished' : index + 1;
}
