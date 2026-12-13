import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AUTO_TIMEFRAMES, CANDLE_SECONDS, TIMEFRAMES, type CandleSize } from '../src/data/timeframes.ts';
import { DataError, type Series } from '../src/data/yahoo.ts';
import type { Reading } from '../src/engine/reading.ts';
import { rulesFingerprint } from '../src/engine/rules.ts';
import type { Candle, Direction } from '../src/engine/types.ts';
import { forecast, type PriceLoader } from '../src/forecast/forecast.ts';
import { pickTimeframe } from '../src/forecast/pick-timeframe.ts';
import { drawCandles, randomWalk } from './helpers.ts';

const NOW = 0;
const FIRST_TIME = 1_700_000_000;
const MORE_THAN_A_WEEK_OF_5M = 2100;

function toSeries(timeframe: CandleSize, candles: Candle[], liveCandle: Candle | null = null): Series {
  const timed = (candle: Candle, index: number): Candle => ({ ...candle, time: FIRST_TIME + index * CANDLE_SECONDS[timeframe] });
  return {
    symbol: 'BTC-USD',
    timeframe,
    price: (liveCandle ?? candles[candles.length - 1]).close,
    priceTime: 0,
    candles: candles.map(timed),
    liveCandle: liveCandle && timed(liveCandle, candles.length),
    liveCandleCloses: null,
    session: { kind: 'crypto', timezone: 'UTC', start: 0, end: 0 },
  };
}

const quietCandles: Candle[] = Array.from({ length: 80 }, (_, time) => ({ time, open: 100, high: 100.5, low: 99.5, close: 100, volume: 1 }));
const doubleTop = drawCandles([[0, 70], [40, 70], [60, 100], [70, 88], [80, 99.5], [100, 76]]);
const breakoutIndex = doubleTop.findIndex((candle, index) => index > 80 && candle.close < 87);

/** Only the 4-hour chart has a pattern: the first `count` candles of a double top. */
function doubleTopOn4h(count: number, liveCandle: Candle | null = null): PriceLoader {
  return async (timeframe) => {
    if (timeframe !== '4h') return toSeries(timeframe, quietCandles);
    return toSeries(timeframe, doubleTop.slice(0, count), liveCandle);
  };
}

test('Auto picks the timeframe that has a pattern', async () => {
  const answer = await forecast('auto', doubleTopOn4h(breakoutIndex - 1), NOW);
  const lead = answer.patterns[answer.leadIndex!];
  assert.equal(answer.timeframe, '4h');
  assert.equal(answer.reading.direction, -1);
  assert.ok(['forming', 'waiting'].includes(answer.reading.phase), answer.reading.phase);
  assert.equal(lead.name, 'Double top');
  assert.ok(lead.target! < lead.linePrice!);
  assert.ok(lead.stop! > lead.linePrice!);
  assert.ok(lead.candlesLeft! > 0);
});

test('the first close past the line starts the confirmation', async () => {
  const answer = await forecast('auto', doubleTopOn4h(breakoutIndex + 1), NOW);
  assert.equal(answer.reading.phase, 'confirming');
  assert.equal(answer.patterns[answer.leadIndex!].candlesHeld, 0);
});

test('an open candle past the line changes nothing', async () => {
  const before = doubleTop[breakoutIndex - 2];
  const fallingCandle: Candle = { ...before, open: before.close, low: 80, close: 81 };
  const calm = await forecast('4h', doubleTopOn4h(breakoutIndex - 1), NOW);
  const falling = await forecast('4h', doubleTopOn4h(breakoutIndex - 1, fallingCandle), NOW);
  assert.ok(falling.price < falling.patterns[falling.leadIndex!].linePrice!, 'the live price is past the line');
  assert.deepEqual(falling.reading, calm.reading);
});

test('one timeframe that fails does not stop the others', async () => {
  const loadPrices: PriceLoader = async (timeframe) => {
    if (timeframe === '1h') throw new DataError('down');
    return doubleTopOn4h(breakoutIndex + 1)(timeframe);
  };
  const answer = await forecast('auto', loadPrices, NOW);
  assert.equal(answer.timeframe, '4h');
});

test("today's change is measured from the last daily close before today", async () => {
  const closedDays = doubleTop.slice(0, 50);
  const openDay: Candle = { ...doubleTop[50], close: 123 };
  const previousCloseWith = async (today: Candle | null) => {
    const loadPrices: PriceLoader = async (size) => (size === '1d' ? toSeries(size, closedDays, today) : toSeries(size, quietCandles));
    return (await forecast('1h', loadPrices, NOW)).previousClose;
  };
  assert.equal(await previousCloseWith(openDay), closedDays[49].close, 'while today is open');
  assert.equal(await previousCloseWith(null), closedDays[48].close, 'after today closed');
});

test("today's change is unknown without the daily chart", async () => {
  const loadPrices: PriceLoader = async (timeframe) => {
    if (timeframe === '1d') throw new DataError('down');
    return toSeries(timeframe, quietCandles);
  };
  const answer = await forecast('1h', loadPrices, NOW);
  assert.equal(answer.previousClose, null);
});

test('when every timeframe fails, the reason is passed on', async () => {
  const loadPrices: PriceLoader = async () => {
    throw new DataError('down');
  };
  await assert.rejects(forecast('auto', loadPrices, NOW), DataError);
});

test('a fault in the analysis is reported, not hidden as a failed download', async () => {
  const loadPrices: PriceLoader = async (size) => {
    const series = toSeries(size, quietCandles);
    return size === '5m' ? { ...series, candles: null as unknown as Candle[] } : series;
  };
  await assert.rejects(forecast('auto', loadPrices, NOW), TypeError);
});

test('every timeframe has its own state, and Auto only takes the larger ones', async () => {
  const patternOnlyOn5m: PriceLoader = async (timeframe) => toSeries(timeframe, timeframe === '5m' ? doubleTop.slice(0, breakoutIndex + 1) : quietCandles);
  const answer = await forecast('auto', patternOnlyOn5m, NOW);
  const pick = answer.picks.find(({ timeframe }) => timeframe === '5m')!;
  assert.equal(pick.phase, 'confirming');
  assert.equal(pick.isAutoCandidate, false);
  assert.deepEqual(answer.picks.map(({ timeframe }) => timeframe).sort(), [...TIMEFRAMES].sort());
  assert.ok(AUTO_TIMEFRAMES.includes(answer.timeframe), answer.timeframe);
});

test('a pattern is gone as soon as price leaves its entry, without waiting for the candle to close', async () => {
  const closedCount = breakoutIndex + 3;
  const { linePrice, target, stop } = (await forecast('4h', doubleTopOn4h(closedCount), NOW)).patterns[0];
  const phaseWhile = async (high: number, low: number, close: number) => {
    const openCandle = { time: 0, open: linePrice!, high, low, close, volume: 1 };
    const { reading, patterns, picks } = await forecast('4h', doubleTopOn4h(closedCount, openCandle), NOW);
    assert.equal(patterns[0]?.phase ?? 'none', reading.phase);
    const pick = picks.find(({ timeframe }) => timeframe === '4h')!;
    assert.equal(pick.phase, reading.phase);
    assert.deepEqual(pick.entry, reading.phase === 'confirmed' ? { target, stop } : null);
    return reading.phase;
  };
  const priceOnTheWay = (share: number) => linePrice! + share * (target! - linePrice!);
  assert.equal(await phaseWhile(linePrice!, priceOnTheWay(0.4), priceOnTheWay(0.4)), 'confirmed');
  assert.equal(await phaseWhile(linePrice!, priceOnTheWay(0.6), priceOnTheWay(0.6)), 'none', 'ran past halfway');
  assert.equal(await phaseWhile(linePrice!, priceOnTheWay(0.6), priceOnTheWay(0.4)), 'confirmed', 'came back in time');
  assert.equal(await phaseWhile(stop!, linePrice!, linePrice!), 'none', 'touched the stop');
  assert.equal(await phaseWhile(linePrice!, target!, linePrice!), 'none', 'touched the target');
});

test('a trend has no entry, so it gets no stop and no target', async () => {
  const risingStairs = drawCandles([[0, 50], [20, 70], [30, 60], [50, 85], [60, 74], [80, 100], [90, 88], [97, 95]]);
  const { patterns } = await forecast('4h', async (timeframe) => toSeries(timeframe, risingStairs), NOW);
  const trend = patterns.find(({ phase }) => phase === 'trend')!;
  assert.equal(trend.name, 'Ascending staircase');
  assert.deepEqual([trend.linePrice, trend.target, trend.stop], [null, null, null]);
});

test('a pattern keeps its id when new candles arrive', async () => {
  const longHistory = [...randomWalk(1500, 3), ...doubleTop];
  const idsAfter = async (count: number) => {
    const answer = await forecast('4h', async (timeframe) => toSeries(timeframe, longHistory.slice(0, count)), NOW);
    return answer.patterns.filter(({ name }) => name === 'Double top').map(({ id }) => id);
  };
  const before = await idsAfter(1500 + breakoutIndex - 1);
  const oneCandleLater = await idsAfter(1500 + breakoutIndex);
  assert.equal(before.length, 1);
  assert.deepEqual(oneCandleLater, before);
});

test('every call carries its record from the same timeframe', async () => {
  const breakout = doubleTop.slice(0, breakoutIndex + 1);
  for (const timeframe of TIMEFRAMES) {
    const answer = await forecast(timeframe, async (each) => toSeries(each, breakout), NOW);
    const { name, record } = answer.patterns[answer.leadIndex!];
    assert.equal(name, 'Double top');
    assert.ok(record!.cases > 0, timeframe);
    assert.ok(answer.tested.marketCount > 0, timeframe);
  }
});

test('the empty room on the right continues right after the last candle', async () => {
  for (const timeframe of TIMEFRAMES) {
    const answer = await forecast(timeframe, async (each) => toSeries(each, randomWalk(MORE_THAN_A_WEEK_OF_5M, 9)), NOW);
    const lastTime = answer.candles[answer.candles.length - 1].time;
    const expected = Array.from({ length: 16 }, (_, i) => lastTime + (i + 1) * CANDLE_SECONDS[timeframe]);
    assert.deepEqual(answer.futureTimes, expected, timeframe);
  }
});

test('a larger timeframe that points the other way lowers the rank', () => {
  const reading = (direction: Direction): Reading => ({ direction, phase: 'confirmed', hasConflict: false, lead: null, active: [] });
  const pickHourly = (largerDirection: Direction) => {
    const picks = pickTimeframe([
      { timeframe: '1h', reading: reading(1) },
      { timeframe: '4h', reading: reading(largerDirection) },
    ]);
    return picks.find((pick) => pick.timeframe === '1h')!;
  };
  const supported = pickHourly(1);
  const opposed = pickHourly(-1);
  assert.equal(supported.opposedBy, null);
  assert.equal(opposed.opposedBy, '4h');
  assert.ok(opposed.score < supported.score);
});

test('stored records belong to the current rules', () => {
  const stored = JSON.parse(readFileSync(new URL('../data/stats.json', import.meta.url), 'utf8'));
  assert.equal(stored.rules, rulesFingerprint(), 'A rule changed. Run: npm run calibrate');
});
