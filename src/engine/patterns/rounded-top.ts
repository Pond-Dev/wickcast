import { fitCurve, levelLine, type Curve } from '../indicators.ts';
import type { Chart, Setup } from '../types.ts';
import { STOP_ROOM, limitToUnit, outlineOf } from './shared.ts';

/** Curve widths to look for, in candles. */
const WIDTHS = [30, 45, 65, 90, 130];
const MIN_FIT = 0.8;
/** The curve must turn near its middle. Fractions of its width. */
const EARLIEST_TURN = 0.35;
const LATEST_TURN = 0.65;
/** Minimum depth at 45 candles. Wider curves must be deeper, as random drift grows with the square root of time. */
const MIN_DEPTH_ATR = 3;
const REFERENCE_WIDTH = 45;
/** How far back towards the rim price must have come, as a fraction of the depth. */
const MIN_RETURN = 0.6;

/** Closes that follow an upside-down U after a rise. Breaks down through the rim, the price where the curve began. */
export function findRoundedTops(chart: Chart): Setup[] {
  return WIDTHS.flatMap((width) => findRoundedTopsOfWidth(chart, width));
}

function findRoundedTopsOfWidth(chart: Chart, width: number): Setup[] {
  const setups: Setup[] = [];
  const halfWidth = Math.floor(width / 2);
  let endIndex = width + halfWidth;
  while (endIndex < chart.candles.length) {
    const setup = toRoundedTop(chart, endIndex, width);
    if (setup) setups.push(setup);
    // Right after a find, the next candles would only show the same curve again.
    endIndex += setup ? halfWidth : 1;
  }
  return setups;
}

function toRoundedTop({ candles, atr }: Chart, endIndex: number, width: number): Setup | null {
  const startIndex = endIndex - width + 1;
  const curve = fitCurve(candles, startIndex, endIndex);
  if (!looksLikeTop(curve)) return null;

  const curveCandles = candles.slice(startIndex, endIndex + 1);
  const closes = curveCandles.map((candle) => candle.close);
  const highs = curveCandles.map((candle) => candle.high);
  const rim = Math.min(...closes.slice(0, Math.floor(width / 8)));
  const crown = curve.priceAt(curve.turningPoint * (width - 1));
  const depth = crown - rim;
  if (depth < MIN_DEPTH_ATR * atr[endIndex] * Math.sqrt(width / REFERENCE_WIDTH)) return null;

  const lastClose = closes[width - 1];
  if (crown - lastClose < MIN_RETURN * depth || lastClose <= rim) return null;

  const roseBefore = closes[0] > candles[startIndex - Math.floor(width / 2)].close;
  if (!roseBefore) return null;

  const recentHigh = Math.max(...highs.slice(-Math.floor(width / 4)));
  const expiryIndex = endIndex + Math.max(8, Math.round(width / 3));
  return {
    pattern: 'rounded',
    name: 'Rounded top',
    family: 'top',
    direction: -1,
    startIndex,
    endIndex,
    readyIndex: endIndex,
    expiryIndex,
    breakUp: null,
    breakDown: levelLine(rim),
    cancelAbove: levelLine(Math.max(...highs)),
    cancelBelow: null,
    stopIfUp: rim,
    stopIfDown: recentHigh + STOP_ROOM * atr[endIndex],
    height: depth,
    quality: limitToUnit(0.5 + (curve.fit - MIN_FIT) * 2.5),
    outline: outlineOf(curve, startIndex, width - 1),
    edges: [[startIndex, rim, expiryIndex, rim]],
  };
}

const looksLikeTop = ({ curvature, fit, turningPoint }: Curve): boolean =>
  curvature < 0 && fit >= MIN_FIT && turningPoint >= EARLIEST_TURN && turningPoint <= LATEST_TURN;
