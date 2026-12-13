import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawCandles, randomWalk, runIndicator } from './helpers.js';

/** The same corners turned over, for the patterns that mirror each other. */
const upsideDown = (corners) => corners.map(([index, price]) => [index, 200 - price]);

/** Points on a U (or an upside-down U) that turns at `middle`. */
const curve = (from, points, middle, bend) =>
  Array.from({ length: points }, (_, i) => {
    const halfWidth = (points - 1) / 2;
    return [from + i * 2, middle + bend * ((i - halfWidth) / (halfWidth + 1)) ** 2];
  });

const STAIRCASE = [[0, 80], [10, 90], [16, 85], [26, 97], [32, 92], [42, 104], [48, 99], [58, 111]];
const ASCENDING_TRIANGLE = [[0, 80], [20, 100], [30, 88], [40, 100], [49, 92], [58, 100], [65, 95.5], [75, 108]];
const SYMMETRICAL_TRIANGLE = [[0, 60], [24, 104], [34, 86], [44, 101], [53, 90], [62, 98], [69, 93.5], [80, 108]];
const BULL_FLAG = [[0, 80], [12, 80], [22, 110], [28, 103], [34, 108], [40, 101], [46, 106], [58, 118]];
const RISING_WEDGE = [[0, 70], [10, 84], [20, 94], [30, 88], [42, 98], [51, 94.5], [62, 102], [80, 82]];
const DOUBLE_TOP = [[0, 70], [20, 100], [30, 88], [40, 99.5], [60, 76]];
const HEAD_AND_SHOULDERS = [[0, 70], [20, 97], [28, 88], [40, 108], [52, 88.5], [61, 97], [78, 76]];
const ROUNDED_TOP = [[0, 60], [30, 86], ...curve(32, 23, 104, -18), [92, 70]];
const CUP_AND_HANDLE = [[0, 88], [10, 100], ...curve(12, 19, 85, 15), [50, 100], [57, 95.5], [72, 112]];

const BREAKOUT_EXAMPLES = [
  ['Ascending triangle', 1, ASCENDING_TRIANGLE],
  ['Descending triangle', -1, upsideDown(ASCENDING_TRIANGLE)],
  ['Symmetrical triangle', 1, SYMMETRICAL_TRIANGLE],
  ['Rising wedge', -1, RISING_WEDGE],
  ['Falling wedge', 1, upsideDown(RISING_WEDGE)],
  ['Bull flag', 1, BULL_FLAG],
  ['Bear flag', -1, upsideDown(BULL_FLAG)],
  ['Double top', -1, DOUBLE_TOP],
  ['Double bottom', 1, upsideDown(DOUBLE_TOP)],
  ['Head and shoulders', -1, HEAD_AND_SHOULDERS],
  ['Rounded top', -1, ROUNDED_TOP],
  ['Rounded bottom', 1, upsideDown(ROUNDED_TOP)],
  ['Cup and handle', 1, CUP_AND_HANDLE],
];

for (const [name, direction, corners] of BREAKOUT_EXAMPLES) {
  test(`finds: ${name}`, async () => {
    const { events } = await runIndicator(drawCandles(corners));
    const breakouts = events.filter((event) => event.event === 'breakout' && event.name === name);
    const namesFound = new Set(events.map((event) => event.name));
    assert.ok(namesFound.has(name), `found only: ${[...namesFound].join(', ') || 'nothing'}`);
    assert.ok(breakouts.some((breakout) => breakout.direction === direction), 'never broke out the expected way');
    assert.ok(breakouts[0].hasExplanation, 'has no text for the tooltip');
  });
}

for (const [name, direction, corners] of [['Ascending staircase', 1, STAIRCASE], ['Descending staircase', -1, upsideDown(STAIRCASE)]]) {
  test(`finds: ${name}, which never asks for an entry`, async () => {
    const { events } = await runIndicator(drawCandles(corners));
    const staircase = events.filter((event) => event.name === name);
    assert.ok(staircase.length > 0);
    assert.ok(staircase[0].hasExplanation, 'has no text for the tooltip');
    assert.ok(staircase.every((event) => event.direction === direction && event.breakoutPrice === null));
  });
}

// The limits of every rule show up in these numbers, which come from the engine this indicator was ported from.
// When a rule changes on purpose, update them.
test('finds as many patterns as the original engine on a random chart', async () => {
  const { events, entries } = await runIndicator(randomWalk(3000, 1));
  const counts = {};
  for (const { event, name } of events) if (event === 'ready') counts[name] = (counts[name] ?? 0) + 1;
  assert.deepEqual(counts, {
    'Ascending staircase': 63,
    'Ascending triangle': 16,
    'Bull flag': 1,
    'Cup and handle': 7,
    'Descending staircase': 99,
    'Descending triangle': 20,
    'Double bottom': 29,
    'Double top': 16,
    'Falling wedge': 41,
    'Head and shoulders': 9,
    'Rising wedge': 37,
    'Rounded bottom': 5,
    'Rounded top': 2,
    'Symmetrical triangle': 23,
  });
  assert.equal(entries.length, 82);
});

/** A double top up to the candle that broke out, and the prices of its trade. */
async function doubleTopAtBreakout() {
  const candles = drawCandles(DOUBLE_TOP);
  const { events } = await runIndicator(candles);
  const { index, breakoutPrice, target, stop } = events.find(({ event }) => event === 'breakout');
  return { untilBreakout: candles.slice(0, index + 1), breakoutIndex: index, breakoutPrice, target, stop };
}

const quietCandles = (price, count) => Array.from({ length: count }, () => ({ open: price, high: price, low: price, close: price, volume: 1000 }));

const ENTRY_OPEN = 'ถึงจุดเข้าแล้ว ▼ ลง';
const ENTRY_AHEAD = 'ยังไม่ถึงจุดเข้า';
const NO_ENTRY = 'ไม่มีจุดเข้า';
const entryTextOf = ({ panel }) => panel[0][0];

test('an entry opens two closes after the breakout, with one alert', async () => {
  const { untilBreakout, breakoutIndex, breakoutPrice, target, stop } = await doubleTopAtBreakout();
  const price = breakoutPrice - 1;
  assert.ok(stop > breakoutPrice, 'the stop of a sell is above');
  assert.ok(target < breakoutPrice, 'the target of a sell is below');

  const oneCloseLater = await runIndicator([...untilBreakout, ...quietCandles(price, 1)]);
  assert.equal(entryTextOf(oneCloseLater), ENTRY_AHEAD);
  assert.deepEqual(oneCloseLater.entries, []);

  const twoClosesLater = await runIndicator([...untilBreakout, ...quietCandles(price, 2)]);
  assert.equal(entryTextOf(twoClosesLater), ENTRY_OPEN);

  const { entries } = await runIndicator([...untilBreakout, ...quietCandles(price, 4)]);
  assert.deepEqual(entries.map(({ index }) => index), [breakoutIndex + 2]);
  assert.match(entries[0].message, /Double top pattern: ▼ ลง/);
  assert.match(entries[0].message, new RegExp(`Target ${target}`));
});

test('a candle that is still open cannot confirm a breakout', async () => {
  const { untilBreakout, breakoutPrice } = await doubleTopAtBreakout();
  const candles = [...untilBreakout, ...quietCandles(breakoutPrice - 1, 2)];
  const result = await runIndicator(candles, { isLastCandleOpen: true });
  assert.equal(entryTextOf(result), ENTRY_AHEAD);
  assert.deepEqual(result.entries, []);
});

test('a candle that is still open can take the entry away', async () => {
  const { untilBreakout, breakoutPrice, target } = await doubleTopAtBreakout();
  const confirmed = [...untilBreakout, ...quietCandles(breakoutPrice - 1, 2)];
  const stillNear = await runIndicator([...confirmed, ...quietCandles(breakoutPrice - 1, 1)], { isLastCandleOpen: true });
  const touchedTarget = { open: breakoutPrice - 1, high: breakoutPrice - 1, low: target, close: breakoutPrice - 1, volume: 1000 };
  const afterTarget = await runIndicator([...confirmed, touchedTarget], { isLastCandleOpen: true });
  assert.equal(entryTextOf(stillNear), ENTRY_OPEN);
  assert.equal(entryTextOf(afterTarget), NO_ENTRY);
});

test('a close back inside right after the breakout cancels it', async () => {
  const { untilBreakout, breakoutPrice } = await doubleTopAtBreakout();
  const { events, entries } = await runIndicator([...untilBreakout, ...quietCandles(breakoutPrice + 0.9, 2)]);
  assert.equal(events.find(({ event, breakoutPrice: price }) => event === 'end' && price !== null).ending, 'failed');
  assert.deepEqual(entries, []);
});

test('a missed entry disappears', async () => {
  const { untilBreakout, breakoutPrice, target } = await doubleTopAtBreakout();
  const entryTextAfter = async (shareOfTheWay, candleCount) => {
    const price = breakoutPrice + shareOfTheWay * (target - breakoutPrice);
    return entryTextOf(await runIndicator([...untilBreakout, ...quietCandles(price, candleCount)]));
  };
  assert.equal(await entryTextAfter(0.4, 7), ENTRY_OPEN, 'five candles after the confirmation');
  assert.equal(await entryTextAfter(0.4, 8), NO_ENTRY, 'six candles after the confirmation');
  assert.equal(await entryTextAfter(0.6, 2), NO_ENTRY, 'past halfway');
});

test('patterns that disagree open no entry', async () => {
  // On this chart a triangle is confirmed at the last candle, while a staircase and others point the other way.
  const { events, entries, panel } = await runIndicator(randomWalk(332, 1));
  assert.ok(events.some(({ event, index }) => event === 'confirmed' && index === 331));
  assert.ok(entries.every(({ index }) => index !== 331));
  assert.deepEqual(panel.slice(0, 2), [[ENTRY_AHEAD], ['รอก่อน pattern ที่เจอชี้ไปคนละทาง']]);
});

/** The last row of the panel after a double top was entered at `entry` and then met one more candle. */
async function recordAfter(lastCandleOf) {
  const trade = await doubleTopAtBreakout();
  const entry = trade.breakoutPrice - 1;
  const { panel } = await runIndicator([...trade.untilBreakout, ...quietCandles(entry, 2), { volume: 1000, ...lastCandleOf(trade, entry) }]);
  return { ...trade, entry, record: panel.at(-1).at(-1) };
}

test('reaching the target counts as a win', async () => {
  const { entry, target, record } = await recordAfter(({ target }, entry) => ({ open: entry, high: entry, low: target - 1, close: target }));
  assert.equal(record, `ชนะ 1 จาก 1 ครั้ง รวม +${(entry - target).toFixed(2)}`);
});

test('when one candle touches both the stop and the target, the stop counts', async () => {
  const { entry, stop, record } = await recordAfter(({ target, stop }, entry) => ({ open: entry, high: stop + 1, low: target - 1, close: entry }));
  assert.equal(record, `ชนะ 0 จาก 1 ครั้ง รวม ${(entry - stop).toFixed(2)}`);
});

test('a jump over the stop loses more than planned', async () => {
  const { entry, stop, record } = await recordAfter(({ stop }, entry) => ({ open: stop + 5, high: stop + 6, low: stop + 4, close: stop + 5 }));
  assert.equal(record, `ชนะ 0 จาก 1 ครั้ง รวม ${(entry - (stop + 5)).toFixed(2)}`);
});

test('a trade that goes nowhere gets 20 candles, even after a shorter pattern', async () => {
  const candles = drawCandles([[0, 70], [20, 100], [26, 88], [32, 99.5], [52, 76]]);
  const { events } = await runIndicator(candles);
  const { index: breakoutIndex, startIndex, readyIndex, breakoutPrice } = events.find(({ event }) => event === 'breakout');
  assert.ok(readyIndex - startIndex < 20);

  const after = await runIndicator([...candles.slice(0, breakoutIndex + 1), ...quietCandles(breakoutPrice - 1, 25)]);
  const { index } = after.events.find(({ ending }) => ending === 'timeout');
  assert.equal(index, breakoutIndex + 20);
});

test('new candles never change the entries of the past', async () => {
  const candles = randomWalk(900, 1);
  const { entries } = await runIndicator(candles);
  assert.ok(entries.length > 5);
  for (const count of [300, 451, 700]) {
    const atThatTime = await runIndicator(candles.slice(0, count));
    assert.deepEqual(atThatTime.entries, entries.filter(({ index }) => index < count), `after ${count} candles`);
  }
});
