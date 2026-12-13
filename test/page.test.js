import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findChanges } from '../public/alerts.js';
import { formatDuration, formatPrice, formatVolume } from '../public/format.js';
import {
  describeCandle,
  describeChange,
  describeChecks,
  describeEvidence,
  describeLevels,
  describePhase,
  describePick,
  describeTest,
  describeVerdict,
} from '../public/wording.js';

const NOW = 1_000;

const record = {
  cases: 1109,
  hitRate: 0.48,
  guessRate: 0.5,
  grade: 'same',
  trades: { count: 900, averageResult: -0.13, winRate: 0.4 },
};

/** A double top that has not broken out yet. */
const waitingPattern = {
  name: 'Double top',
  phase: 'waiting',
  direction: -1,
  linePrice: 95,
  breakUpPrice: null,
  breakDownPrice: 95,
  breakoutIndex: null,
  candlesHeld: 0,
  candlesLeft: 1,
  target: 85,
  stop: 101,
  reward: 1.667,
  volumeRose: null,
  record,
  breakoutShares: null,
};
const confirmedPattern = { ...waitingPattern, phase: 'confirmed', breakDownPrice: null, breakoutIndex: 7, candlesHeld: 2, candlesLeft: null };

const answerWith = (pattern, reading = {}) => ({
  timeframe: '1h',
  price: 100,
  market: { candleCloses: NOW + 1500 },
  horizon: { candles: 10, seconds: 36_000 },
  reading: { direction: pattern?.direction ?? 0, phase: pattern?.phase ?? 'none', hasConflict: false, ...reading },
  patterns: pattern ? [pattern] : [],
  leadIndex: pattern ? 0 : null,
  picks: [{ timeframe: '4h', direction: -1 }],
  tested: { marketCount: 64, betterCount: 0, thisMarket: null },
});

test('the verdict names the direction and what to wait for', () => {
  const verdict = describeVerdict(answerWith(waitingPattern));
  assert.equal(verdict.period, 'Next 10 candles, about 10 hours');
  assert.equal(verdict.word, 'Down');
  assert.equal(verdict.reason, 'Double top is close to its line.');
  assert.deepEqual(verdict.keyPrice, { label: 'Needs a close below', value: '95.00' });
});

test('the deciding price follows the phase', () => {
  const keyPriceOf = (pattern) => describeVerdict(answerWith(pattern)).keyPrice;
  assert.deepEqual(keyPriceOf({ ...confirmedPattern, phase: 'confirming' }), { label: 'Has to stay below', value: '95.00' });
  assert.deepEqual(keyPriceOf(confirmedPattern), { label: 'Wrong if it goes above', value: '101.00' });
  assert.deepEqual(keyPriceOf({ ...confirmedPattern, direction: 1, stop: 90 }), { label: 'Wrong if it goes below', value: '90.00' });
  assert.equal(keyPriceOf({ ...waitingPattern, direction: 0 }), null);
});

test('the steps show how far a pattern has come', () => {
  const stepsOf = (pattern) =>
    describeVerdict(answerWith(pattern)).steps.map(({ label, isReached, isCurrent }) => `${isReached ? '+' : '-'}${label}${isCurrent ? ' now' : ''}`);
  assert.deepEqual(stepsOf(waitingPattern), ['+Forming', '+Waiting now', '-Confirming', '-Confirmed']);
  assert.deepEqual(stepsOf({ ...confirmedPattern, phase: 'confirming', candlesHeld: 1 }), ['+Forming', '+Waiting', '+Confirming 1 of 2 now', '-Confirmed']);
  assert.deepEqual(stepsOf({ ...confirmedPattern, phase: 'late' }), ['+Forming', '+Waiting', '+Confirming', '+Too late now']);
  assert.deepEqual(stepsOf({ ...waitingPattern, phase: 'trend' }), [], 'a trend has no breakout to wait for');
});

test('the verdict admits when there is no clear answer', () => {
  assert.equal(describeVerdict(answerWith(null)).word, 'No pattern');
  assert.equal(describeVerdict(answerWith(waitingPattern, { direction: 0, hasConflict: true })).word, 'Not clear');
  assert.equal(describeVerdict(answerWith({ ...waitingPattern, direction: 0 })).word, 'Not clear');
});

test('every phase has its own sentence', () => {
  const phases = ['forming', 'waiting', 'confirming', 'confirmed', 'late', 'trend'];
  const actions = phases.map((phase) => describePhase({ ...waitingPattern, phase }).action);
  assert.equal(new Set(actions).size, phases.length);
});

test('a breakout counts down the closes that are left', () => {
  const actionAfter = (candlesHeld) => describePhase({ ...confirmedPattern, phase: 'confirming', candlesHeld }).action;
  assert.equal(actionAfter(0), 'Broke out. Wait for 2 more closes.');
  assert.equal(actionAfter(1), 'Broke out. Wait for 1 more close.');
});

test('levels show the line to wait for, and whether price is already past it', () => {
  const levelsAt = (price) => Object.fromEntries(describeLevels(waitingPattern, { ...answerWith(waitingPattern), price }, NOW));
  assert.equal(levelsAt(100)['Down if it closes below'], '95.00 (5.0% away)');
  assert.equal(levelsAt(94)['Down if it closes below'], '95.00 (1.1% past)');
  assert.equal(levelsAt(100)['Expires in'], '1 candle');
  assert.equal(levelsAt(100)['Next candle closes in'], '25 min');
  assert.equal(levelsAt(100)['Up if it closes above'], undefined);
});

test('evidence always compares with guessing', () => {
  const { bars, notes } = describeEvidence(confirmedPattern, answerWith(confirmedPattern), 'Gold');
  assert.deepEqual(bars.map(({ label, share }) => [label, share]), [['This call', 0.48], ['Guessing', 0.5]]);
  assert.equal(notes[0], 'About the same as guessing. 1,109 past cases on 64 markets.');
  assert.equal(notes[1], 'Average trade: −0.13 for every 1 risked, before costs.');
});

test('an untested timeframe says so and shows no rates', () => {
  const answer = { ...answerWith(confirmedPattern), timeframe: '15m', tested: null };
  const { title, bars } = describeEvidence({ ...confirmedPattern, record: null }, answer, 'Gold');
  assert.equal(title, 'Not tested');
  assert.deepEqual(bars, []);
});

test('the note under the chart says when nothing beat guessing', () => {
  assert.match(describeTest({ marketCount: 64, betterCount: 0 }), /no pattern on this timeframe clearly beat guessing/);
  assert.match(describeTest(null), /not financial advice/);
});

test('the checklist follows the breakout, the volume and the larger timeframe', () => {
  const statesOf = (pattern, largerDirection) => {
    const picks = [{ timeframe: '4h', direction: largerDirection }];
    return describeChecks(pattern, { picks, timeframe: '1h' }).map(({ state }) => state);
  };
  assert.deepEqual(statesOf(waitingPattern, 0), ['open', 'open', 'open', 'unknown']);
  assert.deepEqual(statesOf({ ...confirmedPattern, volumeRose: true }, -1), ['done', 'done', 'done', 'done']);
  assert.deepEqual(statesOf({ ...confirmedPattern, volumeRose: false }, 1), ['done', 'done', 'failed', 'failed']);
});

test('a timeframe is summed up in a few words', () => {
  assert.deepEqual(describePick({ direction: -1, phase: 'waiting', hasConflict: false }), { text: '▼ Waiting', tone: 'down' });
  assert.deepEqual(describePick({ direction: 0, phase: 'none', hasConflict: false }), { text: 'No pattern', tone: 'unclear' });
  assert.deepEqual(describePick({ direction: 0, phase: 'waiting', hasConflict: true }), { text: 'Not clear', tone: 'unclear' });
});

test('changes always show their sign', () => {
  assert.deepEqual(describeChange(102, 100), { amount: '+2.00', percent: '+2.00%', tone: 'up' });
  assert.deepEqual(describeChange(98.5, 100), { amount: '−1.50', percent: '−1.50%', tone: 'down' });
  assert.deepEqual(describeChange(100, 100), { amount: '+0.00', percent: '+0.00%', tone: 'unclear' });
});

test('the legend compares a candle with the one before it', () => {
  const candle = { open: 101, high: 105, low: 99, close: 104, volume: 123_580 };
  const { prices, volume, tone } = describeCandle(candle, { close: 100 });
  assert.deepEqual(prices.map(([label, value]) => label + value), ['O101.00', 'H105.00', 'L99.00', 'C104.00', '+4.00 (+4.00%)']);
  assert.equal(volume, '123.58K');
  assert.equal(tone, 'up');

  const firstCandle = describeCandle({ ...candle, volume: 0 }, undefined);
  assert.equal(firstCandle.prices.at(-1)[1], '+3.00 (+2.97%)', 'measured from its own open');
  assert.equal(firstCandle.volume, 'no data');
});

test('alerts come only when a pattern becomes waiting or confirmed', () => {
  const states = new Map();
  const look = (phase, hasConflict = false) =>
    findChanges(states, 'gold', [{ timeframe: '4h', phase, patternName: 'Double top', direction: -1, hasConflict }]);
  assert.equal(look('waiting').length, 0, 'the first look only remembers');
  assert.equal(look('waiting').length, 0, 'nothing changed');
  assert.equal(look('confirming').length, 0, 'not worth an alert');
  assert.deepEqual(look('confirmed'), [{ title: 'Gold 4H: Down', body: 'Double top is confirmed.' }]);
  assert.equal(look('waiting', true).length, 0, 'patterns disagree');
});

test('prices, volumes and durations are short', () => {
  assert.equal(formatVolume(253_970_000), '253.97M');
  assert.equal(formatPrice(3743.7), '3,743.70');
  assert.equal(formatPrice(48234.4), '48,234');
  assert.deepEqual([90, 3600, 14 * 86_400, 70 * 86_400].map(formatDuration), ['2 min', '1 hour', '14 days', '10 weeks']);
});
