import { findSwings } from './indicators.ts';
import { findCupsAndHandles } from './patterns/cup-and-handle.ts';
import { findDoubleTops } from './patterns/double-top.ts';
import { findHeadAndShoulders } from './patterns/head-and-shoulders.ts';
import { findLinePatterns } from './patterns/lines.ts';
import { findRoundedTops } from './patterns/rounded-top.ts';
import { findStaircases } from './patterns/staircase.ts';
import type { Candle, Chart, Direction, Line, PatternId, Setup, Swing } from './types.ts';

/** How far price must turn to count as a swing, in ATRs: small, medium and large patterns. */
const SWING_SIZES = [1.5, 2.5, 4];

/**
 * Finds every pattern in the chart, oldest first. Each setup uses only candles up to its own `readyIndex`.
 *
 * Every rule is written for one direction. The opposite pattern is found by running the same rule
 * on an upside-down chart and turning the result back over.
 */
export function detectPatterns(chart: Chart): Setup[] {
  const flippedChart: Chart = { candles: chart.candles.map(flipCandle), atr: chart.atr };
  const setups: Setup[] = [];

  for (const size of SWING_SIZES) {
    const swings = findSwings(chart.candles, chart.atr, size);
    const flippedSwings = swings.map(flipSwing);
    // A symmetrical triangle is the same shape upside down, so the first search already has it.
    const flippedLinePatterns = findLinePatterns(flippedChart, flippedSwings).filter((setup) => setup.pattern !== 'symmetrical-triangle');
    setups.push(
      ...findLinePatterns(chart, swings),
      ...flippedLinePatterns.map(flipSetup),
      ...findDoubleTops(chart, swings),
      ...findDoubleTops(flippedChart, flippedSwings).map(flipSetup),
      ...findHeadAndShoulders(chart, swings),
      ...findCupsAndHandles(chart, swings),
      ...findStaircases(chart, swings),
      ...findStaircases(flippedChart, flippedSwings).map(flipSetup),
    );
  }
  setups.push(...findRoundedTops(chart), ...findRoundedTops(flippedChart).map(flipSetup));
  return setups.sort(byTimeThenQuality);
}

function byTimeThenQuality(first: Setup, second: Setup): number {
  return (
    first.readyIndex - second.readyIndex ||
    second.quality - first.quality ||
    first.startIndex - second.startIndex ||
    (first.name < second.name ? -1 : 1)
  );
}

/** What each rule's pattern is called when it is found upside down. */
const UPSIDE_DOWN: Partial<Record<PatternId, Pick<Setup, 'pattern' | 'name' | 'family'>>> = {
  staircase: { pattern: 'staircase', name: 'Descending staircase', family: 'falling-stairs' },
  'ascending-triangle': { pattern: 'descending-triangle', name: 'Descending triangle', family: 'line' },
  flag: { pattern: 'flag', name: 'Bear flag', family: 'line' },
  wedge: { pattern: 'wedge', name: 'Falling wedge', family: 'line' },
  'double-top': { pattern: 'double-bottom', name: 'Double bottom', family: 'bottom' },
  rounded: { pattern: 'rounded', name: 'Rounded bottom', family: 'bottom' },
};

function flipCandle({ time, open, high, low, close, volume }: Candle): Candle {
  return { time, open: -open, high: -low, low: -high, close: -close, volume };
}

function flipSwing(swing: Swing): Swing {
  return { ...swing, price: -swing.price, kind: swing.kind === 'high' ? 'low' : 'high' };
}

function flipLine(line: Line | null): Line | null {
  return line && { intercept: -line.intercept, slope: -line.slope };
}

function flipSetup(setup: Setup): Setup {
  return {
    ...setup,
    ...UPSIDE_DOWN[setup.pattern]!,
    direction: -setup.direction as Direction,
    breakUp: flipLine(setup.breakDown),
    breakDown: flipLine(setup.breakUp),
    cancelAbove: flipLine(setup.cancelBelow),
    cancelBelow: flipLine(setup.cancelAbove),
    stopIfUp: -setup.stopIfDown,
    stopIfDown: -setup.stopIfUp,
    outline: setup.outline.map(([index, price]) => [index, -price]),
    edges: setup.edges.map(([fromIndex, fromPrice, toIndex, toPrice]) => [fromIndex, -fromPrice, toIndex, -toPrice]),
  };
}
