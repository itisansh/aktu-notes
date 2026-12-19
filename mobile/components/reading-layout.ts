export function readingLayout(viewport: number, count: number) {
  const gap = 12;
  const cardWidth = Math.max(1, viewport - (count > 1 ? 24 : 0));
  // The last card must be able to reach the same left edge as the first.
  return { cardWidth, gap, snapInterval: cardWidth + gap, tail: viewport - cardWidth };
}
