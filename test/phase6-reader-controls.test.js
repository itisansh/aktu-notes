import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampReaderZoom,
  DEFAULT_READER_ZOOM,
  MAX_READER_ZOOM,
  MIN_READER_ZOOM,
  pageFromSliderX,
  READER_ZOOM_STEP,
  sliderFractionForPage,
  stepReaderZoom,
  zoomControlState
} from '../mobile/services/reader-controls.ts';

test('reader zoom clamping and button stepping synchronize with pinch gestures', () => {
  assert.equal(MIN_READER_ZOOM, 0.5);
  assert.equal(DEFAULT_READER_ZOOM, 1);
  assert.equal(MAX_READER_ZOOM, 2.5);

  assert.equal(clampReaderZoom(0.2), 0.5);
  assert.equal(clampReaderZoom(0.75), 0.75);
  assert.equal(clampReaderZoom(5), 2.5);
  assert.equal(clampReaderZoom(Number.NaN), 1);

  // After pinching in to 1.8x, zooming out with - steps down from 1.8x instead of jumping back to 1x
  assert.equal(stepReaderZoom(1.8, -READER_ZOOM_STEP), 1.55);
  assert.equal(stepReaderZoom(1.8, READER_ZOOM_STEP), 2.05);
  assert.equal(stepReaderZoom(2.4, READER_ZOOM_STEP), 2.5);
  assert.equal(stepReaderZoom(1, -READER_ZOOM_STEP), 0.75);
  assert.equal(stepReaderZoom(0.6, -READER_ZOOM_STEP), 0.5);

  assert.deepEqual(zoomControlState(0.5), { canZoomOut: false, canZoomIn: true });
  assert.deepEqual(zoomControlState(1), { canZoomOut: true, canZoomIn: true });
  assert.deepEqual(zoomControlState(1.8), { canZoomOut: true, canZoomIn: true });
  assert.deepEqual(zoomControlState(2.5), { canZoomOut: true, canZoomIn: false });
});

test('page slider converts positions accurately for single-page and multi-page PDFs', () => {
  assert.equal(sliderFractionForPage(1, 1), 1);
  assert.equal(pageFromSliderX(50, 200, 1), 1);

  assert.equal(sliderFractionForPage(1, 11), 0);
  assert.equal(sliderFractionForPage(6, 11), 0.5);
  assert.equal(sliderFractionForPage(11, 11), 1);

  assert.equal(pageFromSliderX(-20, 200, 11), 1);
  assert.equal(pageFromSliderX(0, 200, 11), 1);
  assert.equal(pageFromSliderX(100, 200, 11), 6);
  assert.equal(pageFromSliderX(250, 200, 11), 11);
});
