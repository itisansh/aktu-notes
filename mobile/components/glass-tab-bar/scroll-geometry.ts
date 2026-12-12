export function hasVerticalOverflow(viewport: number, content: number): boolean {
  return viewport <= 0 || content <= 0 || content > viewport + 1;
}

export function resolveStationarySwipe(dx: number, dy: number): 'collapse' | 'expand' | 'ignore' | null {
  const horizontal = Math.abs(dx);
  const vertical = Math.abs(dy);
  if (horizontal >= 12 && horizontal > vertical) return 'ignore';
  if (vertical < 22 || vertical < horizontal * 1.2) return null;
  return dy < 0 ? 'collapse' : 'expand';
}
