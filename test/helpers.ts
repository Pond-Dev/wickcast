import { averageTrueRange } from '../src/engine/indicators.ts';
import type { Candle, Chart } from '../src/engine/types.ts';

const DAY = 86_400;

export const toChart = (candles: Candle[]): Chart => ({ candles, atr: averageTrueRange(candles) });

/** Random numbers from 0 to 1 that are the same on every run. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Random numbers spread like a bell curve around 0. */
export function seededBellCurve(random: () => number): () => number {
  return () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
}

/** Candles that walk in straight lines through the given [index, price] corners. */
export function drawCandles(corners: [number, number][]): Candle[] {
  const random = seededRandom(7);
  const lastIndex = corners[corners.length - 1][0];
  const candles: Candle[] = [];
  let open = corners[0][1];
  for (let index = 0; index <= lastIndex; index++) {
    const close = priceBetweenCorners(corners, index) + (random() - 0.5) * 0.4;
    candles.push({
      time: index * DAY,
      open,
      high: Math.max(open, close) + 0.3,
      low: Math.min(open, close) - 0.3,
      close,
      volume: 1000,
    });
    open = close;
  }
  return candles;
}

function priceBetweenCorners(corners: [number, number][], index: number): number {
  const next = corners.findIndex(([cornerIndex], position) => position > 0 && index <= cornerIndex);
  const [fromIndex, fromPrice] = corners[next - 1];
  const [toIndex, toPrice] = corners[next];
  return fromPrice + ((toPrice - fromPrice) * (index - fromIndex)) / (toIndex - fromIndex);
}

/** A market that moves at random, so no pattern in it means anything. */
export function randomWalk(count: number, seed: number): Candle[] {
  const random = seededRandom(seed);
  const bellCurve = seededBellCurve(random);
  const candles: Candle[] = [];
  let open = 100;
  for (let index = 0; index < count; index++) {
    const close = open * Math.exp(bellCurve() * 0.012);
    candles.push({
      time: index * DAY,
      open,
      high: Math.max(open, close) * (1 + random() * 0.006),
      low: Math.min(open, close) * (1 - random() * 0.006),
      close,
      volume: 1000 + random() * 500,
    });
    open = close;
  }
  return candles;
}
