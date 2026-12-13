import { levelLine } from '../indicators.ts';
import type { Chart, Setup, Swing } from '../types.ts';
import { MAX_LENGTH, STOP_ROOM, limitToUnit } from './shared.ts';

const SWINGS_NEEDED = 4;
const MIN_LENGTH = 6;
const MIN_HEIGHT_ATR = 2;
/** Fractions of the pattern's height. */
const MAX_TOP_DIFFERENCE = 0.15;
const MIN_RISE_BEFORE = 1.2;
const STRONG_RISE_BEFORE = 2;

/** Two highs at about the same price after a rise. Breaks down through the low between them. */
export function findDoubleTops(chart: Chart, swings: Swing[]): Setup[] {
  const setups: Setup[] = [];
  for (let end = SWINGS_NEEDED; end <= swings.length; end++) {
    const setup = toDoubleTop(chart, swings.slice(end - SWINGS_NEEDED, end));
    if (setup) setups.push(setup);
  }
  return setups;
}

function toDoubleTop({ candles, atr }: Chart, swings: Swing[]): Setup | null {
  const [before, firstTop, dip, secondTop] = swings;
  if (secondTop.kind !== 'high') return null;

  const length = secondTop.index - firstTop.index;
  const height = (firstTop.price + secondTop.price) / 2 - dip.price;
  if (length < MIN_LENGTH || length > MAX_LENGTH) return null;
  if (height < MIN_HEIGHT_ATR * atr[secondTop.index]) return null;

  const topDifference = Math.abs(firstTop.price - secondTop.price);
  const riseBefore = firstTop.price - before.price;
  if (topDifference > MAX_TOP_DIFFERENCE * height) return null;
  if (riseBefore < MIN_RISE_BEFORE * height) return null;

  const highest = Math.max(firstTop.price, secondTop.price);
  const between = candles.slice(firstTop.index, secondTop.index + 1);
  if (between.some((candle) => candle.close > highest)) return null;

  const readyIndex = secondTop.knownAt;
  const quality =
    0.5 +
    (secondTop.price <= firstTop.price ? 0.15 : 0) +
    (riseBefore >= STRONG_RISE_BEFORE * height ? 0.2 : 0) +
    0.15 * (1 - topDifference / (MAX_TOP_DIFFERENCE * height));
  return {
    pattern: 'double-top',
    name: 'Double top',
    family: 'top',
    direction: -1,
    startIndex: firstTop.index,
    endIndex: secondTop.index,
    readyIndex,
    expiryIndex: secondTop.index + Math.max(10, length),
    breakUp: null,
    breakDown: levelLine(dip.price),
    cancelAbove: levelLine(highest),
    cancelBelow: null,
    stopIfUp: dip.price,
    stopIfDown: highest + STOP_ROOM * atr[readyIndex],
    height,
    quality: limitToUnit(quality),
    outline: swings.map((swing) => [swing.index, swing.price]),
    edges: [[firstTop.index, dip.price, secondTop.index + Math.max(10, Math.floor(length / 2)), dip.price]],
  };
}
