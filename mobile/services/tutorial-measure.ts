import type { View } from 'react-native';
import type { TutorialRect } from './tutorial-model';

export function nextTutorialFrame(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    const frame = requestAnimationFrame(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    });
    function cancel() {
      cancelAnimationFrame(frame);
      resolve();
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

export function measureTutorialView(view: View | null | undefined, signal: AbortSignal): Promise<TutorialRect | null> {
  if (!view || signal.aborted) return Promise.resolve(null);
  return new Promise(resolve => {
    const timeout = setTimeout(cancel, 250);
    function complete(rect: TutorialRect | null) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      resolve(rect);
    }
    function cancel() { complete(null); }
    signal.addEventListener('abort', cancel, { once: true });
    try {
      view.measureInWindow((x, y, width, height) => {
        complete(width > 0 && height > 0 && [x, y, width, height].every(Number.isFinite) ? { x, y, width, height } : null);
      });
    } catch {
      cancel();
    }
  });
}

export function sameTutorialRect(a: TutorialRect | null, b: TutorialRect) {
  return !!a && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 &&
    Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;
}
