import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { findChanges, findEntryToShow } from '../public/alerts.js';
import { formatDuration, formatPrice, formatVolume } from '../public/format.js';
import { PATTERN_GUIDE } from '../public/pattern-guide.js';
import {
  describeCandle,
  describeChange,
  describeChecks,
  describeEvidence,
  describeExtraLevels,
  describeLevels,
  describeMarketStatus,
  describeOpenPatterns,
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
  assert.equal(atPhase('trend'), 'ไม่มีจุดเข้า');
  assert.equal(wordOf(null), 'ไม่มีจุดเข้า');
});

test('only an open entry is coloured', () => {
  const toneOf = (pattern, reading) => describeVerdict(answerWith(pattern, reading)).tone;
  for (const phase of ['forming', 'waiting', 'confirming', 'trend']) {
    assert.equal(toneOf({ ...confirmedPattern, phase }), 'unclear', phase);
  }
  assert.equal(toneOf(confirmedPattern), 'entry-down');
  assert.equal(toneOf({ ...confirmedPattern, direction: 1 }), 'entry-up');
  assert.equal(toneOf(confirmedPattern, { direction: 0, hasConflict: true }), 'unclear', 'patterns disagree');
});

test('the advice names the close to wait for', () => {
  const adviceOn = (pattern) => describeVerdict(answerWith(pattern)).advice;
  const confirmingPattern = { ...confirmedPattern, phase: 'confirming' };
  assert.equal(adviceOn({ ...waitingPattern, phase: 'forming' }), 'รอแท่งปิดใต้ 95.00');
  assert.equal(adviceOn(waitingPattern), 'รอแท่งปิดใต้ 95.00');
  assert.equal(adviceOn({ ...waitingPattern, direction: 1 }), 'รอแท่งปิดเหนือ 95.00');
  assert.equal(adviceOn({ ...waitingPattern, direction: 0 }), 'รอแท่งปิดเลยเส้น Breakout ▲ หรือ ▼');
  assert.equal(adviceOn({ ...confirmingPattern, candlesHeld: 0 }), 'ทะลุแล้ว รอปิดใต้ 95.00 อีก 2 แท่ง');
  assert.equal(adviceOn({ ...confirmingPattern, candlesHeld: 1 }), 'ทะลุแล้ว รอปิดใต้ 95.00 อีก 1 แท่ง');
});

test('the advice says when there is nothing left to wait for', () => {
  const adviceOn = (pattern) => describeVerdict(answerWith(pattern)).advice;
  assert.equal(adviceOn(confirmedPattern), 'ยืนยันครบ 2 แท่งแล้ว');
  assert.equal(adviceOn({ ...waitingPattern, phase: 'trend', linePrice: null }), 'เป็นแค่แนวโน้ม ไม่มี Breakout ให้รอ');
  assert.equal(adviceOn(null), 'ไม่มี pattern ในกราฟนี้');
});

test('patterns that disagree are not an entry', () => {
  const { word, advice } = describeVerdict(answerWith(confirmedPattern, { direction: 0, hasConflict: true }));
  assert.equal(word, 'ยังไม่ถึงจุดเข้า');
  assert.equal(advice, 'รอก่อน pattern ที่เจอชี้ไปคนละทาง');
});

test('the levels are what an entry needs, with its record', () => {
  assert.deepEqual(describeLevels(waitingPattern, answerWith(waitingPattern), NOW), [
    ['Breakout ▼', '95.00'],
    ['Target', '85.00'],
    ['Stop loss', '101.00'],
    ['แท่งถัดไปปิดในอีก', '25 นาที'],
    ['เคยถูก', '48% (เดา 50%)'],
  ]);
});

test('a broken line stays in the levels', () => {
  const [breakout] = describeLevels(confirmedPattern, answerWith(confirmedPattern), NOW);
  assert.deepEqual(breakout, ['Breakout ▼', '95.00']);
});

test('a pattern that can break either way shows both lines and no record', () => {
  const eitherWay = { ...waitingPattern, direction: 0, breakUpPrice: 105, target: null, stop: null, record: null };
  const levels = describeLevels(eitherWay, answerWith(eitherWay), NOW);
  assert.deepEqual(levels.map(([label]) => label), ['Breakout ▲', 'Breakout ▼', 'แท่งถัดไปปิดในอีก']);
});

test('a call that was never tested says so next to its prices', () => {
  const levels = describeLevels({ ...confirmedPattern, record: null }, answerWith(confirmedPattern), NOW);
  assert.deepEqual(levels.at(-1), ['เคยถูก', 'ยังไม่มีผลทดสอบ']);
});

test('the expiry and the reward are kept out of the levels', () => {
  assert.deepEqual(describeExtraLevels(waitingPattern), [['หมดอายุในอีก', '1 แท่ง'], ['กำไรต่อความเสี่ยง 1 ส่วน', '1.7']]);
  assert.deepEqual(describeExtraLevels({ ...confirmedPattern, reward: null }), []);
  assert.deepEqual(describeExtraLevels({ ...waitingPattern, phase: 'trend', reward: null }), [], 'a trend has no breakout to run out of time for');
});

test('the market status is the age of the price, or the next opening', () => {
  const opensAt = Date.UTC(2026, 11, 14, 12) / 1000;
  const priceTime = Date.UTC(2026, 11, 11, 12) / 1000;
  assert.match(describeMarketStatus({ priceTime, market: { isOpen: true, opensAt: null } }), /^ราคาเมื่อ .*11 ธ\.ค\./);
  assert.match(describeMarketStatus({ priceTime, market: { isOpen: false, opensAt } }), /^ตลาดปิด เปิดอีกที .*14 ธ\.ค\./);
  assert.equal(describeMarketStatus({ priceTime, market: { isOpen: false, opensAt: null } }), 'ตลาดปิด');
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

test('every pattern that can be found is explained', async () => {
  const stats = JSON.parse(await readFile('data/stats.json', 'utf8'));
  const keys = Object.values(stats.timeframes).flatMap(({ patterns }) => Object.keys(patterns));
  const foundNames = new Set(keys.map((key) => key.split('|')[0]));
  assert.deepEqual(Object.keys(PATTERN_GUIDE).sort(), [...foundNames].sort());
});

test('a sketch moves the way its pattern is expected to break', () => {
  const movesOf = (name) => PATTERN_GUIDE[name].sketch.moves.map((points) => Math.sign(points.at(-1)[1] - points[0][1]));
  assert.deepEqual(movesOf('Double top'), [-1]);
  assert.deepEqual(movesOf('Double bottom'), [1]);
  assert.deepEqual(movesOf('Symmetrical triangle'), [1, -1]);
});

test('alerts come only when a pattern becomes waiting or confirmed', () => {
  const states = new Map();
  const look = (phase, hasConflict = false) =>
    findChanges(states, 'gold', [{ timeframe: '4h', isAutoCandidate: true, phase, patternName: 'Double top', direction: -1, hasConflict }], null);
  assert.equal(look('waiting').length, 0, 'the first look only remembers');
  assert.equal(look('waiting').length, 0, 'nothing changed');
  assert.equal(look('confirming').length, 0, 'not worth an alert');
  assert.deepEqual(look('confirmed'), [{ timeframe: '4h', title: 'ทองคำ 4H: ถึงจุดเข้าแล้ว', body: 'Double top pattern: ลง', entryDirection: null }]);
  assert.equal(look('waiting', true).length, 0, 'patterns disagree');
});

test('small candles only send alerts while their chart is on screen', () => {
  const states = new Map();
  const lookAt5m = (phase, shownTimeframe) =>
    findChanges(states, 'gold', [{ timeframe: '5m', isAutoCandidate: false, phase, patternName: 'Double top', direction: -1, hasConflict: false }], shownTimeframe);
  lookAt5m('forming', null);
  assert.equal(lookAt5m('waiting', null).length, 0);
  assert.equal(lookAt5m('waiting', '5m').length, 0, 'opening the chart is not news');
  assert.equal(lookAt5m('confirmed', '5m').length, 1);
});

test('an alert about an open entry carries its prices and its direction', () => {
  const states = new Map();
  const look = (phase, hasConflict, entry) =>
    findChanges(states, 'gold', [{ timeframe: '4h', isAutoCandidate: true, phase, patternName: 'Double top', direction: -1, hasConflict, entry }], null);
  look('forming', false, null);
  assert.equal(look('waiting', false, null)[0].entryDirection, null, 'no sound yet');
  const prices = { target: 85, stop: 101 };
  assert.equal(look('confirmed', true, prices).length, 0, 'patterns disagree');
  const [change] = look('confirmed', false, prices);
  assert.equal(change.body, 'Double top pattern: ลง, Target 85.00, Stop loss 101.00');
  assert.equal(change.entryDirection, -1);
});

test('the page moves to the best entry that just opened, unless it is already there', () => {
  const nearLine = { timeframe: '15m', entryDirection: null };
  const best = { timeframe: '1h', entryDirection: 1 };
  const second = { timeframe: '4h', entryDirection: -1 };
  assert.equal(findEntryToShow([nearLine, best, second], null), '1h');
  assert.equal(findEntryToShow([best], '4h'), '1h');
  assert.equal(findEntryToShow([best], '1h'), null, 'already on screen');
  assert.equal(findEntryToShow([nearLine], null), null, 'nothing has opened');
});

test('prices, volumes and durations are short', () => {
  assert.equal(formatVolume(253_970_000), '253.97M');
  assert.equal(formatPrice(3743.7), '3,743.70');
  assert.equal(formatPrice(48234.4), '48,234');
  assert.deepEqual([90, 3600, 14 * 86_400, 70 * 86_400].map(formatDuration), ['2 นาที', '1 ชั่วโมง', '14 วัน', '10 สัปดาห์']);
});
