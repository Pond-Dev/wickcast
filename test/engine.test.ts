import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectPatterns } from '../src/engine/detect.ts';
import { followSetup, trackPatterns } from '../src/engine/follow.ts';
import { directionAt, isOpenAt, phaseAt, readChart } from '../src/engine/reading.ts';
import type { Candle, TrackedPattern } from '../src/engine/types.ts';
import { drawCandles, randomWalk, toChart } from './helpers.ts';

interface Example {
  name: string;
  direction: number;
  corners: [number, number][];
}

const upsideDown = (example: Example, name: string): Example => ({
  name,
  direction: -example.direction,
  corners: example.corners.map(([index, price]) => [index, 200 - price]),
});

/** Points on a U (or an upside-down U) that turns at `middle`. */
const curve = (from: number, points: number, middle: number, bend: number): [number, number][] =>
  Array.from({ length: points }, (_, i) => {
    const halfWidth = (points - 1) / 2;
    return [from + i * 2, middle + bend * ((i - halfWidth) / (halfWidth + 1)) ** 2];
  });

const staircase: Example = {
  name: 'Ascending staircase',
  direction: 1,
  corners: [[0, 80], [10, 90], [16, 85], [26, 97], [32, 92], [42, 104], [48, 99], [58, 111]],
};
const ascendingTriangle: Example = {
  name: 'Ascending triangle',
  direction: 1,
  corners: [[0, 80], [20, 100], [30, 88], [40, 100], [49, 92], [58, 100], [65, 95.5], [75, 108]],
};
const symmetricalTriangle: Example = {
  name: 'Symmetrical triangle',
  direction: 1,
  corners: [[0, 60], [24, 104], [34, 86], [44, 101], [53, 90], [62, 98], [69, 93.5], [80, 108]],
};
const bullFlag: Example = {
  name: 'Bull flag',
  direction: 1,
  corners: [[0, 80], [12, 80], [22, 110], [28, 103], [34, 108], [40, 101], [46, 106], [58, 118]],
};
const risingWedge: Example = {
  name: 'Rising wedge',
  direction: -1,
  corners: [[0, 70], [10, 84], [20, 94], [30, 88], [42, 98], [51, 94.5], [62, 102], [80, 82]],
};
const doubleTop: Example = {
  name: 'Double top',
  direction: -1,
  corners: [[0, 70], [20, 100], [30, 88], [40, 99.5], [60, 76]],
};
const headAndShoulders: Example = {
  name: 'Head and shoulders',
  direction: -1,
  corners: [[0, 70], [20, 97], [28, 88], [40, 108], [52, 88.5], [61, 97], [78, 76]],
};
const roundedTop: Example = {
  name: 'Rounded top',
  direction: -1,
  corners: [[0, 60], [30, 86], ...curve(32, 23, 104, -18), [92, 70]],
};
const cupAndHandle: Example = {
  name: 'Cup and handle',
  direction: 1,
  corners: [[0, 88], [10, 100], ...curve(12, 19, 85, 15), [50, 100], [57, 95.5], [72, 112]],
};

const EXAMPLES: Example[] = [
  staircase,
  upsideDown(staircase, 'Descending staircase'),
  ascendingTriangle,
  upsideDown(ascendingTriangle, 'Descending triangle'),
  symmetricalTriangle,
  bullFlag,
  upsideDown(bullFlag, 'Bear flag'),
  risingWedge,
  upsideDown(risingWedge, 'Falling wedge'),
  doubleTop,
  upsideDown(doubleTop, 'Double bottom'),
  headAndShoulders,
  roundedTop,
  upsideDown(roundedTop, 'Rounded bottom'),
  cupAndHandle,
];

for (const { name, direction, corners } of EXAMPLES) {
  test(`finds: ${name}`, () => {
    const patterns = trackPatterns(toChart(drawCandles(corners)));
    const matches = patterns.filter(({ setup }) => setup.name === name);
    const namesFound = new Set(patterns.map(({ setup }) => setup.name));
    assert.ok(matches.length > 0, `found only: ${[...namesFound].join(', ') || 'nothing'}`);

    const isStaircase = name.includes('staircase');
    if (isStaircase) {
      assert.equal(matches[0].setup.direction, direction);
      return;
    }
    const brokeAsExpected = matches.some(({ progress }) => progress.breakoutIndex !== null && progress.direction === direction);
    assert.ok(brokeAsExpected, 'never broke out the expected way');
  });
}

test('no answer ever depends on candles that had not happened yet', () => {
  for (const seed of [3, 11, 42]) {
    const fullChart = toChart(randomWalk(700, seed));
    const patternsWithHindsight = trackPatterns(fullChart);
    for (let index = 150; index < fullChart.candles.length; index += 13) {
      const chartAtThatTime = toChart(fullChart.candles.slice(0, index + 1));
      const withHindsight = readChart(fullChart, patternsWithHindsight, index);
      const atThatTime = readChart(chartAtThatTime, trackPatterns(chartAtThatTime), index);
      assert.deepEqual(summaryOf(withHindsight), summaryOf(atThatTime), `seed ${seed}, candle ${index}`);
    }
  }
});

function summaryOf({ direction, phase, active }: ReturnType<typeof readChart>) {
  const patterns = active.map((pattern) => {
    const { name, startIndex, readyIndex } = pattern.tracked.setup;
    return { name, startIndex, readyIndex, phase: pattern.phase, direction: pattern.direction };
  });
  return { direction, phase, patterns };
}

test('an upside-down chart gives the opposite patterns, with the same ending', () => {
  const candles = randomWalk(900, 5);
  const flipped = candles.map((candle) => ({
    ...candle,
    open: -candle.open,
    high: -candle.low,
    low: -candle.high,
    close: -candle.close,
  }));
  const chart = toChart(candles);

  const found = describeSetups(chart, 1);
  const foundUpsideDown = describeSetups({ candles: flipped, atr: chart.atr }, -1);
  assert.ok(found.length > 0);
  assert.deepEqual(foundUpsideDown, found);
});

/** Where each pattern is, where it points and how it ended. `flip` is -1 to turn the directions over. */
function describeSetups(chart: ReturnType<typeof toChart>, flip: 1 | -1): string[] {
  const withoutOpposite = ['Head and shoulders', 'Cup and handle'];
  return detectPatterns(chart)
    .filter((setup) => !withoutOpposite.includes(setup.name))
    .map((setup) => `${setup.startIndex}-${setup.endIndex} points ${setup.direction * flip || 0}, ended by ${followSetup(setup, chart).outcome}`)
    .sort();
}

test('a breakout is confirmed only after two more closes', () => {
  const chart = toChart(drawCandles(doubleTop.corners));
  const pattern = findDoubleTop(trackPatterns(chart));
  const { breakoutPrice, confirmedIndex, stop, target } = pattern.progress;
  const breakoutIndex = pattern.progress.breakoutIndex!;

  assert.equal(confirmedIndex, breakoutIndex + 2);
  assert.ok(isOpenAt(pattern, breakoutIndex - 1));
  assert.equal(directionAt(pattern, breakoutIndex - 1), -1);
  assert.equal(phaseAt(chart, pattern, breakoutIndex), 'confirming');
  assert.ok(stop > breakoutPrice!, 'the stop of a sell is above');
  assert.ok(target! < breakoutPrice!, 'the target of a sell is below');
});

test('a pattern drops out of the reading once its entry is missed', () => {
  const { pattern, untilBreakout, breakoutPrice } = doubleTopAtBreakout();
  const { confirmedIndex, target } = pattern.progress;
  const readAfter = (price: number, candleCount: number, others: TrackedPattern[] = []) => {
    const quietCandle = { open: price, high: price, low: price, close: price };
    let candles = untilBreakout;
    for (let i = 0; i < candleCount; i++) candles = [...candles, nextCandle(candles, quietCandle)];
    const chart = toChart(candles);
    const followed = { ...pattern, progress: followSetup(pattern.setup, chart) };
    assert.ok(isOpenAt(followed, candles.length - 1), 'the trade itself still runs');
    return readChart(chart, [followed, ...others], candles.length - 1);
  };
  const priceOnTheWay = (share: number) => breakoutPrice + share * (target! - breakoutPrice);
  assert.equal(confirmedIndex, untilBreakout.length + 1);
  assert.equal(readAfter(priceOnTheWay(0.4), 2).phase, 'confirmed');
  assert.equal(readAfter(priceOnTheWay(0.4), 7).phase, 'confirmed', 'five candles after the confirmation');
  assert.equal(readAfter(priceOnTheWay(0.4), 8).phase, 'none', 'six candles after the confirmation');
  assert.equal(readAfter(priceOnTheWay(0.6), 2).phase, 'none', 'past halfway');

  const risingStairs: TrackedPattern = {
    ...pattern,
    setup: { ...pattern.setup, pattern: 'staircase', direction: 1 },
    progress: { ...pattern.progress, direction: 1, breakoutIndex: null, confirmedIndex: null, endIndex: null },
  };
  const { direction, hasConflict } = readAfter(priceOnTheWay(0.6), 2, [risingStairs]);
  assert.equal(direction, 1);
  assert.equal(hasConflict, false, 'a missed pattern has no say');
});

test('a close back inside right after the breakout cancels it', () => {
  const { pattern, untilBreakout, breakoutPrice } = doubleTopAtBreakout();
  const backInside = nextCandle(untilBreakout, {
    open: breakoutPrice - 0.1,
    high: breakoutPrice + 1,
    low: breakoutPrice - 0.2,
    close: breakoutPrice + 0.9,
  });
  const progress = followSetup(pattern.setup, toChart([...untilBreakout, backInside]));
  assert.equal(progress.outcome, 'failed');
});

test('when one candle touches both the stop and the target, the stop counts', () => {
  const { pattern, untilBreakout, breakoutPrice } = doubleTopAtBreakout();
  const touchesBoth = nextCandle(untilBreakout, {
    open: breakoutPrice,
    high: pattern.progress.stop + 1,
    low: pattern.progress.target! - 1,
    close: breakoutPrice,
  });
  const progress = followSetup(pattern.setup, toChart([...untilBreakout, touchesBoth]));
  assert.equal(progress.outcome, 'stop');
});

function findDoubleTop(patterns: TrackedPattern[]): TrackedPattern {
  return patterns.find(({ setup, progress }) => setup.name === 'Double top' && progress.confirmedIndex !== null)!;
}

function doubleTopAtBreakout() {
  const candles = drawCandles(doubleTop.corners);
  const pattern = findDoubleTop(trackPatterns(toChart(candles)));
  const { breakoutIndex, breakoutPrice } = pattern.progress;
  return { pattern, untilBreakout: candles.slice(0, breakoutIndex! + 1), breakoutPrice: breakoutPrice! };
}

function nextCandle(candles: Candle[], prices: Pick<Candle, 'open' | 'high' | 'low' | 'close'>): Candle {
  return { ...prices, time: candles[candles.length - 1].time + 86_400, volume: 1000 };
}
