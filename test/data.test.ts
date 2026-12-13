import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTrading, nextOpen, type Session } from '../src/data/trading-hours.ts';
import { parseChart } from '../src/data/yahoo.ts';

const HOUR = 3600;
const at = (isoTime: string) => Date.parse(isoTime) / 1000;

test('the latest quote joins its candle, and the open candle is kept apart', () => {
  const firstTime = 1_700_002_800;
  const candleCount = 70;
  const quoteIndex = candleCount;
  const emptyIndex = 5;
  const candleTimes = Array.from({ length: candleCount }, (_, i) => firstTime + i * HOUR);
  const quoteTime = candleTimes[candleCount - 1] + 1500;
  const timestamp = [...candleTimes, quoteTime];
  const everywhere = (price: number): (number | null)[] => timestamp.map(() => price);

  const high = everywhere(101);
  const close = everywhere(100);
  high[quoteIndex] = 104;
  close[quoteIndex] = 103;
  close[emptyIndex] = null;

  const series = parseChart(
    {
      meta: { instrumentType: 'CRYPTOCURRENCY', currentTradingPeriod: { regular: { start: firstTime, end: firstTime + 1e6 } } },
      timestamp,
      indicators: { quote: [{ open: everywhere(100), high, low: everywhere(99), close, volume: everywhere(1) }] },
    },
    'BTC-USD',
    '1h',
    quoteTime,
  );
  assert.equal(series.candles.length, candleCount - 2, 'one empty candle dropped, one still open');
  assert.equal(series.liveCandle!.close, 103);
  assert.equal(series.liveCandle!.high, 104);
  assert.equal(series.liveCandleCloses, firstTime + candleCount * HOUR);
});

test('gold rests at the weekend and for an hour a day', () => {
  const gold: Session = { kind: 'futures', timezone: 'America/New_York', start: 0, end: 0 };
  assert.equal(isTrading(gold, at('2026-12-12T15:00Z')), false, 'Saturday');
  assert.equal(isTrading(gold, at('2026-12-14T22:30Z')), false, 'daily break');
  assert.equal(isTrading(gold, at('2026-12-14T15:00Z')), true, 'Monday');
  assert.equal(nextOpen(gold, at('2026-12-13T09:00Z')), at('2026-12-13T23:00Z'), 'Sunday 18:00 in New York');
});

test('bitcoin never rests', () => {
  const bitcoin: Session = { kind: 'crypto', timezone: 'UTC', start: 0, end: 0 };
  assert.equal(isTrading(bitcoin, at('2026-12-12T15:00Z')), true);
  assert.equal(nextOpen(bitcoin, at('2026-12-12T15:00Z')), null);
});
