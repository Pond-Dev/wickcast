import type { Curve } from '../indicators.ts';
import type { Candle } from '../types.ts';

/** Longer patterns say little about the next few candles. */
export const MAX_LENGTH = 250;

/** Room between a swing and the stop, in ATRs, so a small poke past the swing does not trigger it. */
export const STOP_ROOM = 0.25;

/** Volume counts as fading below this share of what it was. */
const FADING_VOLUME = 0.9;
const CURVE_SEGMENTS = 16;

export const limitToUnit = (value: number): number => Math.max(0, Math.min(1, value));

/** Whether trading was quieter in the second half of the pattern than in the first. */
export function volumeFades(candles: Candle[], from: number, to: number): boolean {
  const middle = Math.floor((from + to) / 2);
  const firstHalf = meanVolume(candles, from, middle);
  const secondHalf = meanVolume(candles, middle + 1, to);
  return firstHalf > 0 && secondHalf < firstHalf * FADING_VOLUME;
}

function meanVolume(candles: Candle[], from: number, to: number): number {
  let total = 0;
  for (let i = from; i <= to; i++) total += candles[i].volume;
  return total / (to - from + 1);
}

/** Points along a fitted curve, ready to draw. */
export function outlineOf(curve: Curve, startIndex: number, length: number): [number, number][] {
  const points: [number, number][] = [];
  for (let segment = 0; segment <= CURVE_SEGMENTS; segment++) {
    const offset = (segment / CURVE_SEGMENTS) * length;
    points.push([startIndex + offset, curve.priceAt(offset)]);
  }
  return points;
}
