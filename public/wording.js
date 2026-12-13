/** Every sentence on the page that depends on the answer. No drawing here, so all of it can be tested. */
import { CANDLE_NAMES, formatCount, formatDuration, formatPercent, formatPrice, plural } from './format.js';

const CONFIRM_CANDLES = 2;

export const DIRECTION_WORDS = { 1: 'Up', 0: 'Either way', '-1': 'Down' };

export const PHASE_WORDS = {
  forming: 'Forming',
  waiting: 'Waiting',
  confirming: 'Confirming',
  confirmed: 'Confirmed',
  late: 'Too late',
  trend: 'Trend',
  none: 'No pattern',
};

/** The big answer at the top of the panel. */
export function describeVerdict({ reading, horizon, patterns, leadIndex }) {
  const period = `Next ${horizon.candles} candles, about ${formatDuration(horizon.seconds)}`;
  if (reading.phase === 'none') {
    return { period, word: 'No pattern', action: 'Nothing to wait for yet.', reason: 'None of the 11 patterns is on this chart now.' };
  }
  if (reading.hasConflict) {
    return { period, word: 'Not clear', action: 'Wait.', reason: 'Open patterns point both ways.' };
  }
  const lead = patterns[leadIndex];
  const word = reading.direction === 0 ? 'Not clear' : DIRECTION_WORDS[reading.direction];
  return { period, word, ...describePhase(lead) };
}

/** What a pattern's phase means for someone watching it. */
export function describePhase(pattern) {
  const { name, phase, candlesHeld } = pattern;
  const closesLeft = CONFIRM_CANDLES - candlesHeld;
  switch (phase) {
    case 'forming':
      return { action: 'Wait. No breakout yet.', reason: `${name} is taking shape. ${breakoutCondition(pattern)}` };
    case 'waiting':
      return { action: 'Almost there, but wait.', reason: `${name} is close to its line. ${breakoutCondition(pattern)}` };
    case 'confirming':
      return {
        action: `Broke out. Wait for ${plural(closesLeft, 'more close')}.`,
        reason: `${name} has to hold past its line first.`,
      };
    case 'confirmed':
      return { action: 'Confirmed.', reason: `${name} broke out and held for ${CONFIRM_CANDLES} candles.` };
    case 'late':
      return { action: 'Too late to enter.', reason: `${name} was confirmed over 5 candles ago, or half of its move is done.` };
    case 'trend':
      return { action: 'Trend only.', reason: `${name} shows a trend. It has no breakout to wait for.` };
  }
}

function breakoutCondition({ direction, linePrice }) {
  if (direction === 0) return 'It can break either way.';
  return `It needs a close ${direction > 0 ? 'above' : 'below'} ${formatPrice(linePrice)}.`;
}

/** The prices and countdowns that matter in the current phase, as [label, value] rows. */
export function describeLevels(pattern, { price, market }, now) {
  const { direction, phase, linePrice, breakUpPrice, breakDownPrice, breakoutIndex, candlesLeft, target, stop, reward } = pattern;
  const rows = [];
  const hasBrokenOut = breakoutIndex !== null;
  if (hasBrokenOut) {
    rows.push(['Broke out at', formatPrice(linePrice)]);
  } else if (phase !== 'trend') {
    if (breakUpPrice !== null && direction >= 0) {
      rows.push(['Up if it closes above', withDistance(breakUpPrice, price, price > breakUpPrice)]);
    }
    if (breakDownPrice !== null && direction <= 0) {
      rows.push(['Down if it closes below', withDistance(breakDownPrice, price, price < breakDownPrice)]);
    }
    rows.push(['Expires in', plural(candlesLeft, 'candle')]);
  }
  if (market.candleCloses !== null && market.candleCloses > now) {
    rows.push(['Next candle closes in', formatDuration(market.candleCloses - now)]);
  }
  if (target !== null) rows.push(['Target', formatPrice(target)]);
  if (stop !== null) rows.push(['Stop', formatPrice(stop)]);
  if (reward !== null) rows.push(['Gain per 1 risked', reward.toFixed(1)]);
  return rows;
}

function withDistance(level, price, isPast) {
  const distance = formatPercent(Math.abs(level - price) / price, 1);
  return `${formatPrice(level)} (${distance} ${isPast ? 'past' : 'away'})`;
}

const GRADE_SENTENCES = {
  better: 'Better than guessing, on both older and newer data.',
  same: 'About the same as guessing.',
  worse: 'Worse than guessing.',
  few: 'Too few cases to tell.',
};

/** How this kind of call did in the past: bars to compare, and the sentences under them. */
export function describeEvidence(pattern, { tested, timeframe }, marketName) {
  const { record, breakoutShares } = pattern;
  if (!tested) {
    return { title: 'Not tested', bars: [], notes: [`Prices for ${CANDLE_NAMES[timeframe]} candles go back only 60 days, too short to measure.`] };
  }
  if (breakoutShares) {
    const bars = [
      { label: 'Broke up', share: breakoutShares.up, tone: 'up' },
      { label: 'Broke down', share: breakoutShares.down, tone: 'down' },
    ];
    return { title: 'Which way it broke before', bars, notes: [`Measured on ${plural(tested.marketCount, 'market')}.`] };
  }
  if (!record) return { title: 'Not tested', bars: [], notes: ['This call never came up in the back-test.'] };

  const bars = [
    { label: 'This call', share: record.hitRate, tone: 'call' },
    { label: 'Guessing', share: record.guessRate, tone: 'guess' },
  ];
  const notes = [`${GRADE_SENTENCES[record.grade]} ${plural(record.cases, 'past case')} on ${plural(tested.marketCount, 'market')}.`];
  if (record.trades) notes.push(`Average trade: ${formatSigned(record.trades.averageResult)} for every 1 risked, before costs.`);
  if (tested.thisMarket) notes.push(describeOwnRecord(tested.thisMarket, marketName));
  return { title: 'How often this was right', bars, notes };
}

function describeOwnRecord({ hitRate, guessRate, cases }, marketName) {
  const rates = `${formatPercent(hitRate)} right, guessing ${formatPercent(guessRate)}`;
  return `${marketName} alone, all confirmed patterns: ${rates} (${plural(cases, 'case')}).`;
}

const formatSigned = (value) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`;

/** The checklist. `state` is done, open (still to come), failed or unknown. */
export function describeChecks(pattern, { picks, timeframe }) {
  const { phase, direction, breakoutIndex, candlesHeld, volumeRose } = pattern;
  if (phase === 'trend') return [];
  const hasBrokenOut = breakoutIndex !== null;
  return [
    { state: hasBrokenOut ? 'done' : 'open', text: 'A candle closed past the line' },
    {
      state: candlesHeld >= CONFIRM_CANDLES ? 'done' : 'open',
      text: `The next ${CONFIRM_CANDLES} candles held (${candlesHeld} of ${CONFIRM_CANDLES})`,
    },
    checkVolume(hasBrokenOut, volumeRose),
    checkLargerTimeframe(direction, picks, timeframe),
  ];
}

function checkVolume(hasBrokenOut, volumeRose) {
  if (!hasBrokenOut) return { state: 'open', text: 'Volume rises on the breakout' };
  if (volumeRose === null) return { state: 'unknown', text: 'No volume data for the breakout' };
  return volumeRose ? { state: 'done', text: 'Volume rose on the breakout' } : { state: 'failed', text: 'Volume did not rise on the breakout' };
}

const TIMEFRAMES_SMALL_TO_LARGE = ['15m', '1h', '4h', '1d', '1wk'];

function checkLargerTimeframe(direction, picks, timeframe) {
  const larger = TIMEFRAMES_SMALL_TO_LARGE[TIMEFRAMES_SMALL_TO_LARGE.indexOf(timeframe) + 1];
  if (!larger) return { state: 'unknown', text: 'This is the largest timeframe' };

  const name = `The ${CANDLE_NAMES[larger]} chart`;
  const largerDirection = picks.find((pick) => pick.timeframe === larger)?.direction ?? 0;
  if (direction === 0 || largerDirection === 0) return { state: 'unknown', text: `${name} has no clear direction` };
  if (largerDirection === direction) return { state: 'done', text: `${name} points the same way` };
  return { state: 'failed', text: `${name} points the other way` };
}

/** The reminder under the chart. */
export function describeTest(tested) {
  const advice = 'Treat a call as an idea to check, not a signal to follow. This is not financial advice.';
  if (!tested) return advice;
  const markets = plural(tested.marketCount, 'market');
  const finding =
    tested.betterCount === 0
      ? `In tests on ${markets}, no pattern on this timeframe clearly beat guessing.`
      : `In tests on ${markets}, ${formatCount(tested.betterCount)} of the calls on this timeframe clearly beat guessing.`;
  return `${finding} ${advice}`;
}
