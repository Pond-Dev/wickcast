import type { Series } from '../data/yahoo.ts';
import { CONFIRM_CANDLES } from '../engine/follow.ts';
import { priceAt } from '../engine/indicators.ts';
import { nextBreakout, type ActivePattern } from '../engine/reading.ts';
import { HORIZON_CANDLES } from '../engine/samples.ts';
import type { PatternRecord } from '../engine/stats.ts';
import type { Candle, Chart, Direction, Line, PatternId, Phase, Setup, TrackedPattern } from '../engine/types.ts';
import { breakoutShares, recordOf } from './records.ts';

/** With fewer past cases, the range of outcomes is not worth drawing. */
const MIN_CASES_FOR_RANGE = 30;
/** Breakout volume is compared with the mean of this many candles before it. */
const VOLUME_CANDLES = 20;
const HIGH_VOLUME = 1.3;

/** Everything the page shows about one pattern. Indexes count from the first candle on the page. */
export interface PatternView extends TradePlan {
  id: string;
  pattern: PatternId;
  name: string;
  direction: Direction;
  phase: Phase;
  breakUpPrice: number | null;
  breakDownPrice: number | null;
  /** The live price is already past the line, but its candle has not closed. */
  isCrossing: boolean;
  breakoutIndex: number | null;
  /** Closes beyond the line since the breakout candle. */
  candlesHeld: number;
  /** Candles left before the pattern expires without a breakout. */
  candlesLeft: number | null;
  volumeRose: boolean | null;
  record: PatternRecord | null;
  /** Only for a pattern that can break either way. */
  breakoutShares: { up: number; down: number } | null;
  range: OutcomeRange | null;
  outline: Setup['outline'];
  edges: Edge[];
}

type Edge = Setup['edges'][number];

interface TradePlan {
  /** The line that was broken, or the one price has to pass next. */
  linePrice: number | null;
  target: number | null;
  stop: number | null;
  /** Possible gain divided by possible loss. */
  reward: number | null;
}

/** Where price went after similar calls: the middle case and the range that holds the middle 60%. */
interface OutcomeRange {
  fromIndex: number;
  fromPrice: number;
  steps: { low: number; middle: number; high: number }[];
}

export function describePattern(series: Series, chart: Chart, active: ActivePattern, firstShownIndex: number): PatternView {
  const { phase, direction, tracked } = active;
  const { setup, progress } = tracked;
  const { price, timeframe } = series;
  const { breakoutIndex } = progress;
  const lastIndex = chart.candles.length - 1;
  const hasBrokenOut = breakoutIndex !== null;
  const record = recordOf(timeframe, setup.name, direction, phase);

  // Lines are read at the candle now being formed, because that is the one that can cross them.
  const priceOnLine = (line: Line | null) => (hasBrokenOut || line === null ? null : priceAt(line, lastIndex + 1));
  const breakUpPrice = priceOnLine(setup.breakUp);
  const breakDownPrice = priceOnLine(setup.breakDown);
  const isAbove = breakUpPrice !== null && price > breakUpPrice;
  const isBelow = breakDownPrice !== null && price < breakDownPrice;
  return {
    ...planTrade(tracked, price, lastIndex + 1),
    // Built from times, because every new candle shifts the positions.
    id: `${setup.name} ${chart.candles[setup.startIndex].time} ${chart.candles[setup.readyIndex].time}`,
    pattern: setup.pattern,
    name: setup.name,
    direction,
    phase,
    breakUpPrice,
    breakDownPrice,
    isCrossing: isAbove || isBelow,
    breakoutIndex: hasBrokenOut ? breakoutIndex - firstShownIndex : null,
    candlesHeld: hasBrokenOut ? Math.min(CONFIRM_CANDLES, lastIndex - breakoutIndex) : 0,
    candlesLeft: hasBrokenOut ? null : Math.max(0, setup.expiryIndex - lastIndex),
    volumeRose: hasBrokenOut ? didVolumeRise(chart.candles, breakoutIndex) : null,
    record,
    breakoutShares: direction === 0 ? breakoutShares(timeframe, setup.name) : null,
    range: record && outcomeRange(chart, active, record, firstShownIndex),
    outline: setup.outline.map(([index, outlinePrice]) => [index - firstShownIndex, outlinePrice]),
    edges: setup.edges.map((edge) => edgeToDraw(edge, breakoutIndex ?? Infinity, firstShownIndex)),
  };
}

/** Edges stop at the breakout, because past it the line has done its job. */
function edgeToDraw([fromIndex, fromPrice, toIndex, toPrice]: Edge, breakoutIndex: number, firstShownIndex: number): Edge {
  const endIndex = Math.min(toIndex, breakoutIndex);
  const endPrice = fromPrice + ((toPrice - fromPrice) * (endIndex - fromIndex)) / (toIndex - fromIndex);
  return [fromIndex - firstShownIndex, fromPrice, endIndex - firstShownIndex, endPrice];
}

function planTrade({ setup, progress }: TrackedPattern, price: number, nextIndex: number): TradePlan {
  if (progress.breakoutIndex !== null) {
    const { breakoutPrice, target, stop, direction } = progress;
    return { linePrice: breakoutPrice, target, stop, reward: rewardPerRisk(price, target!, stop, direction) };
  }

  const { direction } = setup;
  const linePrice = nextBreakout(setup, nextIndex, price)?.price ?? null;
  if (direction === 0) return { linePrice, target: null, stop: null, reward: null };

  const stop = direction > 0 ? setup.stopIfUp : setup.stopIfDown;
  const hasTarget = linePrice !== null && setup.height > 0;
  if (!hasTarget) return { linePrice, target: null, stop, reward: null };

  const target = linePrice + direction * setup.height;
  return { linePrice, target, stop, reward: rewardPerRisk(linePrice, target, stop, direction) };
}

function rewardPerRisk(entry: number, target: number, stop: number, direction: Direction): number | null {
  const risk = (entry - stop) * direction;
  const gain = (target - entry) * direction;
  return risk > 0 ? Math.max(0, gain / risk) : null;
}

/** Null when the market reports no volume. */
function didVolumeRise(candles: Candle[], breakoutIndex: number): boolean | null {
  const before = candles.slice(Math.max(0, breakoutIndex - VOLUME_CANDLES), breakoutIndex);
  const usual = before.reduce((total, candle) => total + candle.volume, 0) / before.length;
  const { volume } = candles[breakoutIndex];
  return usual > 0 && volume > 0 ? volume >= HIGH_VOLUME * usual : null;
}

function outcomeRange(chart: Chart, active: ActivePattern, record: PatternRecord, firstShownIndex: number): OutcomeRange | null {
  const callIndex = callIndexOf(active);
  const candlesSinceCall = chart.candles.length - 1 - callIndex;
  if (record.cases < MIN_CASES_FOR_RANGE || candlesSinceCall >= HORIZON_CANDLES) return null;

  const fromPrice = chart.candles[callIndex].close;
  const priceAfter = (moveInAtr: number) => fromPrice + active.direction * moveInAtr * chart.atr[callIndex];
  const { low, middle, high } = record.path;
  return {
    fromIndex: callIndex - firstShownIndex,
    fromPrice,
    steps: middle.map((move, step) => {
      const bounds = [priceAfter(low[step]), priceAfter(high[step])];
      return { low: Math.min(...bounds), middle: priceAfter(move), high: Math.max(...bounds) };
    }),
  };
}

/** The candle at which the pattern reached its current phase, and so the one its record is measured from. */
function callIndexOf({ phase, tracked: { setup, progress } }: ActivePattern): number {
  if (phase === 'confirmed' || phase === 'late') return progress.confirmedIndex!;
  if (phase === 'confirming') return progress.breakoutIndex!;
  return setup.readyIndex;
}
