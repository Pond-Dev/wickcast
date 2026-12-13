import { fitLine, indexOfLowest, priceAt } from '../indicators.ts';
import type { Chart, Direction, Line, PatternId, Setup, Swing } from '../types.ts';
import { MAX_LENGTH, STOP_ROOM, limitToUnit, volumeFades } from './shared.ts';

/*
 * Patterns held between two straight lines: triangles, wedges and flags.
 * Limits below are fractions of the pattern's height at its start, unless the name says ATR or candles.
 */
const MIN_LENGTH = 10;
const MIN_HEIGHT_ATR = 1.5;
const MAX_MISS = 0.12;
const MAX_CLOSE_OUTSIDE = 0.1;

/** How far a line moves from the pattern's start to its end. */
const FLAT = 0.15;
const CLEAR_SLOPE = 0.3;
const FLAG_SLOPE = 0.1;
const WEDGE_CONVERGENCE = 0.25;

/** Height at the end divided by height at the start. */
const TRIANGLE_MAX_END_HEIGHT = 0.7;
const FLAG_MIN_END_HEIGHT = 0.7;
const FLAG_MAX_END_HEIGHT = 1.35;

/** The pole is the sharp move before a flag. */
const POLE_MIN_FLAG_HEIGHTS = 2;
const POLE_MIN_ATR_PER_CANDLE = 0.4;
const POLE_MIN_SEARCH_CANDLES = 12;
const FLAG_MAX_POLE_LOST = 0.6;

/** Triangles and wedges need five touches. A flag is short, so four are enough. */
const TOUCHES_TO_TRY = [6, 5, 4];
const MIN_TRIANGLE_TOUCHES = 5;

/** How long to wait for a breakout, as a fraction of the pattern's length. */
const PATIENCE = 0.75;
const MIN_PATIENCE_CANDLES = 10;
const MIN_FLAG_PATIENCE_CANDLES = 8;
const DRAW_AHEAD_CANDLES = 12;

interface Channel {
  swings: Swing[];
  highs: Swing[];
  lows: Swing[];
  top: Line;
  bottom: Line;
  startIndex: number;
  endIndex: number;
  length: number;
  startHeight: number;
  endHeight: number;
  /** The largest distance between a swing and its line. */
  largestMiss: number;
  /** How far each line moves from start to end, and how far price moved over as many candles before. */
  topMove: number;
  bottomMove: number;
  moveBefore: number;
}

interface Shape {
  pattern: PatternId;
  name: string;
  direction: Direction;
  height: number;
  /** Whether the pattern shows up where the article says it should. */
  fitsTrend: boolean;
  breakUp: Line | null;
  breakDown: Line | null;
  cancelAbove: Line | null;
  cancelBelow: Line | null;
}

export function findLinePatterns(chart: Chart, swings: Swing[]): Setup[] {
  const setups: Setup[] = [];
  for (let end = Math.min(...TOUCHES_TO_TRY); end <= swings.length; end++) {
    const setup = findLinePatternEndingAt(chart, swings, end);
    if (setup) setups.push(setup);
  }
  return setups;
}

function findLinePatternEndingAt(chart: Chart, swings: Swing[], end: number): Setup | null {
  for (const touches of TOUCHES_TO_TRY) {
    if (touches > end) continue;
    const channel = fitChannel(chart, swings.slice(end - touches, end));
    const shape = channel && recogniseShape(chart, channel);
    if (shape) return toSetup(chart, channel, shape);
  }
  return null;
}

/** Draws one line through the highs and one through the lows, if price really stays between them. */
function fitChannel({ candles, atr }: Chart, swings: Swing[]): Channel | null {
  const startIndex = swings[0].index;
  const endIndex = swings[swings.length - 1].index;
  const length = endIndex - startIndex;
  if (length < MIN_LENGTH || length > MAX_LENGTH) return null;

  const highs = swings.filter((swing) => swing.kind === 'high');
  const lows = swings.filter((swing) => swing.kind === 'low');
  const top = fitLine(highs);
  const bottom = fitLine(lows);
  const startHeight = priceAt(top, startIndex) - priceAt(bottom, startIndex);
  const endHeight = priceAt(top, endIndex) - priceAt(bottom, endIndex);
  if (startHeight < MIN_HEIGHT_ATR * atr[endIndex] || endHeight <= 0) return null;

  const missesOf = (points: Swing[], line: Line) => points.map((swing) => Math.abs(swing.price - priceAt(line, swing.index)));
  const largestMiss = Math.max(...missesOf(highs, top), ...missesOf(lows, bottom));
  if (largestMiss > MAX_MISS * startHeight) return null;

  for (let i = startIndex; i <= endIndex; i++) {
    const { close } = candles[i];
    if (close > priceAt(top, i) + MAX_CLOSE_OUTSIDE * startHeight) return null;
    if (close < priceAt(bottom, i) - MAX_CLOSE_OUTSIDE * startHeight) return null;
  }

  const indexBefore = Math.max(0, startIndex - length);
  return {
    swings,
    highs,
    lows,
    top,
    bottom,
    startIndex,
    endIndex,
    length,
    startHeight,
    endHeight,
    largestMiss,
    topMove: (priceAt(top, endIndex) - priceAt(top, startIndex)) / startHeight,
    bottomMove: (priceAt(bottom, endIndex) - priceAt(bottom, startIndex)) / startHeight,
    moveBefore: (candles[startIndex].close - candles[indexBefore].close) / startHeight,
  };
}

function recogniseShape(chart: Chart, channel: Channel): Shape | null {
  if (channel.swings.length < MIN_TRIANGLE_TOUCHES) return asBullFlag(chart, channel);
  return asAscendingTriangle(channel) ?? asSymmetricalTriangle(channel) ?? asRisingWedge(channel) ?? asBullFlag(chart, channel);
}

/** Flat highs, rising lows. Usually breaks up, but a break down counts too. */
function asAscendingTriangle(channel: Channel): Shape | null {
  const { top, bottom, topMove, bottomMove, startHeight, moveBefore } = channel;
  if (Math.abs(topMove) > FLAT || bottomMove < CLEAR_SLOPE) return null;
  return {
    pattern: 'ascending-triangle',
    name: 'Ascending triangle',
    direction: 1,
    height: startHeight,
    fitsTrend: moveBefore > 0.5,
    breakUp: top,
    breakDown: bottom,
    cancelAbove: null,
    cancelBelow: null,
  };
}

/** Falling highs, rising lows. Follows the trend before it. Without one it can go either way. */
function asSymmetricalTriangle(channel: Channel): Shape | null {
  const { top, bottom, topMove, bottomMove, startHeight, endHeight, moveBefore } = channel;
  if (topMove > -FLAT || bottomMove < FLAT) return null;
  if (endHeight / startHeight > TRIANGLE_MAX_END_HEIGHT) return null;

  const hasTrend = Math.abs(moveBefore) >= 1;
  return {
    pattern: 'symmetrical-triangle',
    name: 'Symmetrical triangle',
    direction: hasTrend ? (Math.sign(moveBefore) as Direction) : 0,
    height: startHeight,
    fitsTrend: hasTrend,
    breakUp: top,
    breakDown: bottom,
    cancelAbove: null,
    cancelBelow: null,
  };
}

/** Both lines rise and close in on each other. Breaks down. */
function asRisingWedge(channel: Channel): Shape | null {
  const { top, bottom, topMove, bottomMove, startHeight } = channel;
  if (topMove < FLAT || bottomMove - topMove < WEDGE_CONVERGENCE) return null;
  return {
    pattern: 'wedge',
    name: 'Rising wedge',
    direction: -1,
    height: startHeight,
    fitsTrend: true,
    breakUp: null,
    breakDown: bottom,
    cancelAbove: top,
    cancelBelow: null,
  };
}

/** A sharp rise, then two parallel lines sloping gently down. Breaks up. */
function asBullFlag(chart: Chart, channel: Channel): Shape | null {
  const { swings, top, bottom, topMove, bottomMove, startHeight, endHeight, endIndex } = channel;
  const firstHigh = swings[0];
  if (firstHigh.kind !== 'high' || topMove > -FLAG_SLOPE || bottomMove > -FLAG_SLOPE) return null;

  const narrowing = endHeight / startHeight;
  if (narrowing < FLAG_MIN_END_HEIGHT || narrowing > FLAG_MAX_END_HEIGHT) return null;

  const height = (startHeight + endHeight) / 2;
  const pole = measurePole(chart, channel);
  if (pole.rise < POLE_MIN_FLAG_HEIGHTS * height || !pole.isSharp) return null;

  const poleLost = firstHigh.price - priceAt(bottom, endIndex);
  if (poleLost > FLAG_MAX_POLE_LOST * pole.rise) return null;
  return {
    pattern: 'flag',
    name: 'Bull flag',
    direction: 1,
    height,
    fitsTrend: true,
    breakUp: top,
    breakDown: null,
    cancelAbove: null,
    cancelBelow: bottom,
  };
}

function measurePole({ candles, atr }: Chart, { swings, startIndex, length }: Channel): { rise: number; isSharp: boolean } {
  const searchFrom = Math.max(0, startIndex - Math.max(POLE_MIN_SEARCH_CANDLES, length));
  const footIndex = indexOfLowest(candles, searchFrom, startIndex);
  const rise = swings[0].price - candles[footIndex].low;
  const duration = startIndex - footIndex;
  const isSharp = duration > 0 && rise / duration >= POLE_MIN_ATR_PER_CANDLE * atr[startIndex];
  return { rise, isSharp };
}

function toSetup({ candles, atr }: Chart, channel: Channel, { fitsTrend, ...shape }: Shape): Setup | null {
  const { swings, highs, lows, top, bottom, startIndex, endIndex, length, startHeight, largestMiss } = channel;
  const readyIndex = swings[swings.length - 1].knownAt;
  const minPatience = shape.pattern === 'flag' ? MIN_FLAG_PATIENCE_CANDLES : MIN_PATIENCE_CANDLES;
  const patience = Math.max(minPatience, Math.round(length * PATIENCE));
  const expiryIndex = Math.min(endIndex + patience, Math.floor(indexWhereLinesMeet(top, bottom)));
  if (expiryIndex < readyIndex) return null;

  const stopRoom = STOP_ROOM * atr[readyIndex];
  const drawTo = Math.min(expiryIndex, readyIndex + DRAW_AHEAD_CANDLES);
  const quality =
    0.45 +
    (swings.length === 6 ? 0.15 : 0) +
    (fitsTrend ? 0.2 : 0) +
    (volumeFades(candles, startIndex, endIndex) ? 0.1 : 0) +
    0.1 * (1 - largestMiss / (MAX_MISS * startHeight));
  return {
    ...shape,
    family: 'line',
    startIndex,
    endIndex,
    readyIndex,
    expiryIndex,
    stopIfUp: lows[lows.length - 1].price - stopRoom,
    stopIfDown: highs[highs.length - 1].price + stopRoom,
    quality: limitToUnit(quality),
    outline: [],
    edges: [edgeBetween(top, highs[0].index, drawTo), edgeBetween(bottom, lows[0].index, drawTo)],
  };
}

const edgeBetween = (line: Line, from: number, to: number): Setup['edges'][number] => [from, priceAt(line, from), to, priceAt(line, to)];

function indexWhereLinesMeet(top: Line, bottom: Line): number {
  const closingSpeed = bottom.slope - top.slope;
  return closingSpeed > 0 ? (top.intercept - bottom.intercept) / closingSpeed : Infinity;
}
