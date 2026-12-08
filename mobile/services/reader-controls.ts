export const MIN_READER_ZOOM = 0.5;
export const DEFAULT_READER_ZOOM = 1;
export const MAX_READER_ZOOM = 2.5;
export const READER_ZOOM_STEP = 0.25;
export const ZOOM_EPSILON = 0.02;

/**
 * Clamps a zoom factor to the reader's sensible [MIN_READER_ZOOM, MAX_READER_ZOOM] range.
 */
export function clampReaderZoom(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_READER_ZOOM;
  return Math.max(MIN_READER_ZOOM, Math.min(MAX_READER_ZOOM, Number(value.toFixed(2))));
}

/**
 * Steps the current zoom (whether set via pinch or buttons) by delta within allowed limits.
 */
export function stepReaderZoom(currentZoom: number, delta: number): number {
  return clampReaderZoom(clampReaderZoom(currentZoom) + delta);
}

/**
 * Returns whether zoom-out / zoom-in controls should be enabled for the current zoom level.
 */
export function zoomControlState(currentZoom: number): { canZoomOut: boolean; canZoomIn: boolean } {
  const zoom = clampReaderZoom(currentZoom);
  return {
    canZoomOut: zoom > MIN_READER_ZOOM + ZOOM_EPSILON,
    canZoomIn: zoom < MAX_READER_ZOOM - ZOOM_EPSILON
  };
}

/**
 * Computes normalized [0, 1] slider progress for a 1-based page number.
 */
export function sliderFractionForPage(page: number, totalPages: number): number {
  if (!Number.isFinite(totalPages) || totalPages <= 1) return 1;
  const clamped = Math.max(1, Math.min(totalPages, Math.round(page)));
  return (clamped - 1) / (totalPages - 1);
}

/**
 * Converts a horizontal touch position along the slider track into a 1-based page number.
 */
export function pageFromSliderX(x: number, trackWidth: number, totalPages: number): number {
  const total = Math.max(1, Math.floor(totalPages || 1));
  if (total <= 1 || !Number.isFinite(trackWidth) || trackWidth <= 0) return 1;
  const ratio = Math.max(0, Math.min(1, x / trackWidth));
  return Math.max(1, Math.min(total, Math.round(ratio * (total - 1)) + 1));
}
