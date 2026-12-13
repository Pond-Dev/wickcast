import type { Candle, Line, Swing } from './types.ts';

const ATR_PERIOD = 14;

/** Average true range: the typical size of a candle, gaps included. Looks only backwards. */
export function averageTrueRange(candles: Candle[]): number[] {
  const result: number[] = [];
  let average = 0;
  for (let i = 0; i < candles.length; i++) {
    const previousClose = i > 0 ? candles[i - 1].close : candles[i].open;
    const trueRange = Math.max(candles[i].high, previousClose) - Math.min(candles[i].low, previousClose);
    average += (trueRange - average) / Math.min(i + 1, ATR_PERIOD);
    result.push(average);
  }
  return result;
}

/**
 * Finds swing highs and lows. A swing counts once price has moved away from it by `atrMultiple` ATRs.
 * `knownAt` records that candle, so no rule can use a swing before it was visible.
 */
export function findSwings(candles: Candle[], atr: number[], atrMultiple: number): Swing[] {
  const swings: Swing[] = [];
  const swingHigh = (index: number, knownAt: number): Swing => ({ index, price: candles[index].high, kind: 'high', knownAt });
  const swingLow = (index: number, knownAt: number): Swing => ({ index, price: candles[index].low, kind: 'low', knownAt });
  let lookingFor: 'either' | 'high' | 'low' = 'either';
  let highest = 0;
  let lowest = 0;

  for (let i = 1; i < candles.length; i++) {
    const { high, low } = candles[i];
    const reversal = atrMultiple * atr[i];

    if (lookingFor === 'either') {
      if (high > candles[highest].high) highest = i;
      if (low < candles[lowest].low) lowest = i;
      const hasMovedEnough = candles[highest].high - candles[lowest].low >= reversal;
      if (hasMovedEnough && highest > lowest) {
        swings.push(swingLow(lowest, i));
        lookingFor = 'high';
      } else if (hasMovedEnough && lowest > highest) {
        swings.push(swingHigh(highest, i));
        lookingFor = 'low';
      }
    } else if (lookingFor === 'high') {
      if (high > candles[highest].high) {
        highest = i;
      } else if (candles[highest].high - low >= reversal) {
        swings.push(swingHigh(highest, i));
        lowest = indexOfLowest(candles, highest + 1, i);
        lookingFor = 'low';
      }
    } else {
      if (low < candles[lowest].low) {
        lowest = i;
      } else if (high - candles[lowest].low >= reversal) {
        swings.push(swingLow(lowest, i));
        highest = indexOfHighest(candles, lowest + 1, i);
        lookingFor = 'high';
      }
    }
  }
  return swings;
}

export function indexOfLowest(candles: Candle[], from: number, to: number): number {
  let lowest = from;
  for (let i = from + 1; i <= to; i++) {
    if (candles[i].low < candles[lowest].low) lowest = i;
  }
  return lowest;
}

function indexOfHighest(candles: Candle[], from: number, to: number): number {
  let highest = from;
  for (let i = from + 1; i <= to; i++) {
    if (candles[i].high > candles[highest].high) highest = i;
  }
  return highest;
}

export const priceAt = (line: Line, index: number): number => line.intercept + line.slope * index;

export const levelLine = (price: number): Line => ({ intercept: price, slope: 0 });

const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** The straight line closest to all points (least squares). */
export function fitLine(points: { index: number; price: number }[]): Line {
  const meanIndex = average(points.map((point) => point.index));
  const meanPrice = average(points.map((point) => point.price));
  let covariance = 0;
  let variance = 0;
  for (const { index, price } of points) {
    covariance += (index - meanIndex) * (price - meanPrice);
    variance += (index - meanIndex) ** 2;
  }
  const slope = variance > 0 ? covariance / variance : 0;
  return { slope, intercept: meanPrice - slope * meanIndex };
}

export interface Curve {
  /** Positive = U shape, negative = upside-down U. */
  curvature: number;
  /** Where the curve turns, as a fraction of its width. */
  turningPoint: number;
  /** How closely prices follow the curve: 1 = exactly, 0 = not at all. */
  fit: number;
  /** Price on the curve, `offset` candles after its start. */
  priceAt: (offset: number) => number;
}

/** The parabola closest to the closing prices (least squares). x is counted from the middle candle. */
export function fitCurve(candles: Candle[], from: number, to: number): Curve {
  const count = to - from + 1;
  const middle = (count - 1) / 2;
  let sumX2 = 0;
  let sumX4 = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2Y = 0;
  let sumY2 = 0;
  for (let offset = 0; offset < count; offset++) {
    const x = offset - middle;
    const x2 = x * x;
    const y = candles[from + offset].close;
    sumX2 += x2;
    sumX4 += x2 * x2;
    sumY += y;
    sumXY += x * y;
    sumX2Y += x2 * y;
    sumY2 += y * y;
  }
  const curvature = (count * sumX2Y - sumX2 * sumY) / (count * sumX4 - sumX2 * sumX2);
  const tilt = sumXY / sumX2;
  const base = (sumY - curvature * sumX2) / count;
  const totalVariation = sumY2 - (sumY * sumY) / count;
  const explainedVariation = curvature * sumX2Y + tilt * sumXY + base * sumY - (sumY * sumY) / count;
  return {
    curvature,
    turningPoint: curvature ? (middle - tilt / (2 * curvature)) / (count - 1) : NaN,
    fit: totalVariation > 0 ? explainedVariation / totalVariation : 0,
    priceAt: (offset) => curvature * (offset - middle) ** 2 + tilt * (offset - middle) + base,
  };
}
