import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackPatterns } from '../src/engine/follow.ts';
import { answerSamples, patternSamples, type Sample } from '../src/engine/samples.ts';
import { gradeOf, scoreSamples, summarize, type Score } from '../src/engine/stats.ts';
import type { Candle } from '../src/engine/types.ts';
import { seededBellCurve, seededRandom, toChart } from './helpers.ts';

const WEEK = 7 * 86_400;
const MARKETS = 14;
const CANDLES_PER_MARKET = 6000;
const MOVES_PER_CANDLE = 8;

/** `carry` is how much of each move continues in the next one. Above 0, breakouts really work. 0 is pure chance. */
function simulateMarket(seed: number, carry: number): Candle[] {
  const bellCurve = seededBellCurve(seededRandom(seed));
  const candles: Candle[] = [];
  let price = 100;
  let drift = 0;
  for (let index = 0; index < CANDLES_PER_MARKET; index++) {
    const open = price;
    let high = price;
    let low = price;
    for (let move = 0; move < MOVES_PER_CANDLE; move++) {
      const step = drift + bellCurve() * 0.004;
      drift = carry * step;
      price *= Math.exp(step);
      high = Math.max(high, price);
      low = Math.min(low, price);
    }
    candles.push({ time: index * 3600, open, high, low, close: price, volume: 1 });
  }
  return candles;
}

function measureMarkets(carry: number) {
  const breakouts: Sample[] = [];
  const answers: Sample[] = [];
  for (let market = 1; market <= MARKETS; market++) {
    const chart = toChart(simulateMarket(market * 7919, carry));
    const patterns = trackPatterns(chart);
    // Far apart in time, so the markets count as independent.
    const moveInTime = (sample: Sample): Sample => ({ ...sample, time: sample.time + market * 1e9 });
    const marketBreakouts = patternSamples(chart, patterns).filter((sample) => sample.key.endsWith('breakout'));
    breakouts.push(...marketBreakouts.map(moveInTime));
    answers.push(...answerSamples(chart, patterns).map(moveInTime));
  }
  const isRecent = (sample: Sample) => sample.index > CANDLES_PER_MARKET * 0.7;
  return { breakouts: summarize(breakouts, isRecent, WEEK), answers: summarize(answers, isRecent, WEEK) };
}

test('a market where moves continue is graded better than guessing', () => {
  const { breakouts } = measureMarkets(0.85);
  assert.ok(breakouts.edge > 0.04, `edge ${breakouts.edge}`);
  assert.equal(breakouts.grade, 'better');
});

test('a random market is not graded better than guessing', () => {
  const { breakouts, answers } = measureMarkets(0);
  for (const record of [breakouts, answers]) {
    assert.ok(Math.abs(record.edge) < 0.03, `edge ${record.edge}`);
    assert.notEqual(record.grade, 'better');
  }
});

test('the score compares with guessing, not with 50%', () => {
  const sample = (wasRight: boolean, time: number): Sample => ({
    key: 'any',
    index: 0,
    time,
    wasRight,
    guessRate: 0.6,
    path: [],
    tradeResult: null,
  });
  const score = scoreSamples([sample(true, 0), sample(true, 100), sample(false, 200), sample(false, 300)], 100);
  assert.equal(score.hitRate, 0.5);
  assert.ok(Math.abs(score.edge + 0.1) < 1e-9, `edge ${score.edge}`);
});

test('"better" needs both the older and the newer data', () => {
  const score = (cases: number, zScore: number): Score => ({ cases, hitRate: 0, guessRate: 0, edge: 0, zScore });
  assert.equal(gradeOf(score(500, 3), score(350, 2.5), score(150, 0.2)), 'same');
  assert.equal(gradeOf(score(500, 3), score(350, 2.5), score(150, 1.4)), 'better');
  assert.equal(gradeOf(score(60, 5), score(40, 5), score(20, 5)), 'few');
});
