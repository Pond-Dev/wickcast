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
  describeOpenPatterns,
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
  tested: { marketCount: 64, historyDays: 1103, betterCount: 0, thisMarket: null },
});

test('the big answer says whether the entry is open', () => {
  const wordOf = (pattern) => describeVerdict(answerWith(pattern)).word;
  const atPhase = (phase) => wordOf({ ...confirmedPattern, phase });
  assert.equal(atPhase('forming'), 'ยังไม่ถึงจุดเข้า');
  assert.equal(atPhase('waiting'), 'ยังไม่ถึงจุดเข้า');
  assert.equal(atPhase('confirming'), 'ยังไม่ถึงจุดเข้า');
  assert.equal(atPhase('confirmed'), 'ถึงจุดเข้าแล้ว ▼ ลง');
  assert.equal(wordOf({ ...confirmedPattern, direction: 1 }), 'ถึงจุดเข้าแล้ว ▲ ขึ้น');
  assert.equal(atPhase('late'), 'เลยจุดเข้าแล้ว');
  assert.equal(atPhase('trend'), 'ไม่มีจุดเข้า');
  assert.equal(wordOf(null), 'ไม่มีจุดเข้า');
});

test('only an open entry is coloured', () => {
  const toneOf = (pattern, reading) => describeVerdict(answerWith(pattern, reading)).tone;
  for (const phase of ['forming', 'waiting', 'confirming', 'late', 'trend']) {
    assert.equal(toneOf({ ...confirmedPattern, phase }), 'unclear', phase);
  }
  assert.equal(toneOf(confirmedPattern), 'entry-down');
  assert.equal(toneOf({ ...confirmedPattern, direction: 1 }), 'entry-up');
  assert.equal(toneOf(confirmedPattern, { direction: 0, hasConflict: true }), 'unclear', 'patterns disagree');
});

test('the prices are the one to wait for, or all that an open entry needs', () => {
  const pricesOf = (pattern) => describeVerdict(answerWith(pattern)).prices.map(({ label, value }) => `${label} ${value}`);
  assert.deepEqual(pricesOf(waitingPattern), ['Breakout ▼ ต้องปิดใต้ 95.00']);
  assert.deepEqual(pricesOf({ ...confirmedPattern, phase: 'confirming' }), ['Breakout ▼ ต้องอยู่ใต้ 95.00']);
  assert.deepEqual(pricesOf(confirmedPattern), ['ราคาตอนนี้ 100.00', 'Target 85.00', 'Stop loss 101.00']);
  assert.deepEqual(pricesOf({ ...confirmedPattern, phase: 'late' }), []);
  assert.deepEqual(pricesOf({ ...waitingPattern, direction: 0 }), []);
});

test('the direction and how long it counts for come with the answer', () => {
  const outlookOf = (pattern) => describeVerdict(answerWith(pattern)).outlook;
  assert.equal(outlookOf(waitingPattern), 'Pattern ชี้ลงใน 10 แท่งถัดไป (ประมาณ 10 ชั่วโมง)');
  assert.equal(outlookOf({ ...waitingPattern, direction: 0 }), null);
});

test('an open entry says how such calls did in the past', () => {
  const reasonWith = (changedRecord) => describeVerdict(answerWith({ ...confirmedPattern, record: changedRecord })).reason;
  assert.match(reasonWith(record), /สัญญาณแบบนี้แม่นพอ ๆ กับการเดา$/);
  assert.match(reasonWith({ ...record, grade: 'worse' }), /สัญญาณแบบนี้แม่นน้อยกว่าการเดา$/);
  assert.doesNotMatch(reasonWith(null), /สัญญาณแบบนี้/);
});

test('the steps show how far a pattern has come', () => {
  const stepsOf = (pattern) =>
    describeVerdict(answerWith(pattern)).steps.map(({ label, isReached, isCurrent }) => `${isReached ? '+' : '-'}${label}${isCurrent ? ' now' : ''}`);
  assert.deepEqual(stepsOf(waitingPattern), ['+กำลังก่อตัว', '+รอทะลุ now', '-รอยืนยัน', '-ถึงจุดเข้า']);
  assert.deepEqual(stepsOf({ ...confirmedPattern, phase: 'confirming', candlesHeld: 1 }), ['+กำลังก่อตัว', '+รอทะลุ', '+รอยืนยัน 1 จาก 2 now', '-ถึงจุดเข้า']);
  assert.deepEqual(stepsOf({ ...confirmedPattern, phase: 'late' }), ['+กำลังก่อตัว', '+รอทะลุ', '+รอยืนยัน', '+เลยจุดเข้า now']);
  assert.deepEqual(stepsOf({ ...waitingPattern, phase: 'trend' }), [], 'a trend has no breakout to wait for');
});

test('patterns that disagree are not an entry', () => {
  const { word, reason, prices } = describeVerdict(answerWith(confirmedPattern, { direction: 0, hasConflict: true }));
  assert.equal(word, 'ยังไม่ถึงจุดเข้า');
  assert.equal(reason, 'pattern ที่เจอชี้ไปคนละทาง');
  assert.deepEqual(prices, []);
});

test('every phase has its own sentence', () => {
  const phases = ['forming', 'waiting', 'confirming', 'confirmed', 'late', 'trend'];
  const actions = phases.map((phase) => describePhase({ ...waitingPattern, phase }).action);
  assert.equal(new Set(actions).size, phases.length);
});

test('sentences call a pattern by its English name', () => {
  const { reason } = describePhase(waitingPattern);
  assert.equal(reason, 'ราคาใกล้ถึงเส้นของ Double top pattern แล้ว');
});

test('a breakout counts down the closes that are left', () => {
  const actionAfter = (candlesHeld) => describePhase({ ...confirmedPattern, phase: 'confirming', candlesHeld }).action;
  assert.equal(actionAfter(0), 'ทะลุแล้ว รออีก 2 แท่ง');
  assert.equal(actionAfter(1), 'ทะลุแล้ว รออีก 1 แท่ง');
});

test('levels show the line to wait for, and whether price is already past it', () => {
  const levelsAt = (price) => Object.fromEntries(describeLevels(waitingPattern, { ...answerWith(waitingPattern), price }, NOW));
  assert.equal(levelsAt(100)['Breakout ▼'], '95.00 (อีก 5.0%)');
  assert.equal(levelsAt(94)['Breakout ▼'], '95.00 (เลยมา 1.1%)');
  assert.equal(levelsAt(100)['หมดอายุในอีก'], '1 แท่ง');
  assert.equal(levelsAt(100)['แท่งถัดไปปิดในอีก'], '25 นาที');
  assert.equal(levelsAt(100)['Breakout ▲'], undefined);
});

test('evidence always compares with guessing', () => {
  const { bars, notes } = describeEvidence(confirmedPattern, answerWith(confirmedPattern), 'ทองคำ');
  assert.deepEqual(bars.map(({ label, share }) => [label, share]), [['สัญญาณนี้', 0.48], ['เดา', 0.5]]);
  assert.equal(notes[0], 'แม่นพอ ๆ กับการเดา (วัดจาก 1,109 ครั้ง ใน 64 ตลาด)');
  assert.equal(notes[1], 'ผลเฉลี่ยต่อครั้ง −0.13 ต่อความเสี่ยง 1 ส่วน ยังไม่หักค่าธรรมเนียม');
});

test('evidence from a short history says so', () => {
  const notesFrom = (historyDays) => {
    const answer = answerWith(confirmedPattern);
    return describeEvidence(confirmedPattern, { ...answer, tested: { ...answer.tested, historyDays } }, 'ทองคำ').notes;
  };
  const warning = 'ราคาย้อนหลังมีแค่ 91 วัน ผลจึงเชื่อได้น้อยกว่ากราฟที่ใหญ่กว่า';
  assert.ok(notesFrom(91).includes(warning));
  assert.equal(notesFrom(1103).length, notesFrom(91).length - 1);
});

test('a call that never came up in the back-test shows no rates', () => {
  const { title, bars } = describeEvidence({ ...confirmedPattern, record: null }, answerWith(confirmedPattern), 'ทองคำ');
  assert.equal(title, 'ยังไม่มีผลทดสอบ');
  assert.deepEqual(bars, []);
});

test('the note under the chart says when nothing beat guessing', () => {
  assert.match(describeTest({ marketCount: 64, betterCount: 0 }), /ไม่มี pattern ไหนในกรอบเวลานี้ที่ชนะการเดาชัดเจน/);
  assert.match(describeTest({ marketCount: 64, betterCount: 0 }), /ไม่ใช่คำแนะนำการลงทุน/);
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
  assert.deepEqual(describePick({ direction: -1, phase: 'waiting', hasConflict: false }), { text: '▼ รอทะลุ', tone: 'unclear' });
  assert.deepEqual(describePick({ direction: -1, phase: 'confirmed', hasConflict: false }), { text: '▼ ถึงจุดเข้า', tone: 'entry-down' });
  assert.deepEqual(describePick({ direction: 0, phase: 'none', hasConflict: false }), { text: 'ไม่พบ pattern', tone: 'unclear' });
  assert.deepEqual(describePick({ direction: 0, phase: 'waiting', hasConflict: true }), { text: 'ไม่ชัดเจน', tone: 'unclear' });
});

test('every open pattern is listed with its own state', () => {
  const patterns = [confirmedPattern, { ...waitingPattern, name: 'Cup and handle', phase: 'forming', direction: 1 }];
  assert.deepEqual(describeOpenPatterns(patterns, { hasConflict: false }), [
    { title: 'Double top pattern', text: '▼ ถึงจุดเข้า', tone: 'entry-down' },
    { title: 'Cup and handle pattern', text: '▲ กำลังก่อตัว', tone: 'unclear' },
  ]);
  const tonesInConflict = describeOpenPatterns(patterns, { hasConflict: true }).map(({ tone }) => tone);
  assert.deepEqual(tonesInConflict, ['unclear', 'unclear']);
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
  assert.equal(firstCandle.volume, 'ไม่มีข้อมูล');
});

test('alerts come only when a pattern becomes waiting or confirmed', () => {
  const states = new Map();
  const look = (phase, hasConflict = false) =>
    findChanges(states, 'gold', [{ timeframe: '4h', isAutoCandidate: true, phase, patternName: 'Double top', direction: -1, hasConflict }]);
  assert.equal(look('waiting').length, 0, 'the first look only remembers');
  assert.equal(look('waiting').length, 0, 'nothing changed');
  assert.equal(look('confirming').length, 0, 'not worth an alert');
  assert.deepEqual(look('confirmed'), [{ title: 'ทองคำ 4H: ถึงจุดเข้าแล้ว', body: 'Double top pattern: ลง' }]);
  assert.equal(look('waiting', true).length, 0, 'patterns disagree');
});

test('small candles never send alerts', () => {
  const states = new Map();
  const lookAt5m = (phase) =>
    findChanges(states, 'gold', [{ timeframe: '5m', isAutoCandidate: false, phase, patternName: 'Double top', direction: -1, hasConflict: false }]);
  lookAt5m('waiting');
  assert.deepEqual(lookAt5m('confirmed'), []);
});

test('prices, volumes and durations are short', () => {
  assert.equal(formatVolume(253_970_000), '253.97M');
  assert.equal(formatPrice(3743.7), '3,743.70');
  assert.equal(formatPrice(48234.4), '48,234');
  assert.deepEqual([90, 3600, 14 * 86_400, 70 * 86_400].map(formatDuration), ['2 นาที', '1 ชั่วโมง', '14 วัน', '10 สัปดาห์']);
});
