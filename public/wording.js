/** Every sentence on the page that depends on the answer, in Thai. No drawing here, so all of it can be tested. */
import { CHART_NAMES, countOf, formatCount, formatDuration, formatPercent, formatPrice, formatSigned, formatVolume } from './format.js';

const CONFIRM_CANDLES = 2;

export const DIRECTION_WORDS = { 1: 'ขึ้น', 0: 'ขึ้นหรือลงก็ได้', '-1': 'ลง' };

export const PHASE_WORDS = {
  forming: 'กำลังก่อตัว',
  waiting: 'รอทะลุ',
  confirming: 'รอยืนยัน',
  confirmed: 'ถึงจุดเข้า',
  late: 'เลยจุดเข้า',
  trend: 'แนวโน้ม',
  none: 'ไม่พบ pattern',
};

const NO_ENTRY = 'ไม่มีจุดเข้า';
const ENTRY_AHEAD = 'ยังไม่ถึงจุดเข้า';
export const ENTRY_OPEN = 'ถึงจุดเข้าแล้ว';
const ENTRY_MISSED = 'เลยจุดเข้าแล้ว';

/** Patterns keep their English names, the ones that articles and videos about them use. */
export const patternTitle = (name) => `${name} pattern`;

/** The prices of a pattern, called the same on the chart and in the text. The arrow says which side to close on. */
export const breakoutName = (direction) => `Breakout ${direction > 0 ? '▲' : '▼'}`;
export const TARGET = 'Target';
export const STOP_LOSS = 'Stop loss';

const ARROWS = { 1: '▲ ', 0: '', '-1': '▼ ' };

/** The name of a direction's colour in style.css. */
export const TONES = { 1: 'up', 0: 'unclear', '-1': 'down' };

/** The state of one timeframe in a few words, such as "▼ รอทะลุ". */
export function describePick(pick) {
  const { direction, phase, hasConflict } = pick;
  return { text: hasConflict ? 'ไม่ชัดเจน' : ARROWS[direction] + PHASE_WORDS[phase], tone: entryTone(pick) };
}

/** The name and state of every open pattern. While they disagree the answer is to wait, so none of them is coloured. */
export function describeOpenPatterns(patterns, { hasConflict }) {
  return patterns.map(({ name, direction, phase }) => ({
    title: patternTitle(name),
    text: ARROWS[direction] + PHASE_WORDS[phase],
    tone: entryTone({ direction, phase, hasConflict }),
  }));
}

/** Green and red are kept for an entry that is open right now, so that nothing else looks like one. */
const entryTone = (reading) => (isEntryOpen(reading) ? `entry-${TONES[reading.direction]}` : TONES[0]);

const isEntryOpen = ({ phase, hasConflict }) => phase === 'confirmed' && !hasConflict;

/** How far a price moved from an earlier one, in money and in percent. */
export function describeChange(price, earlierPrice) {
  const change = price - earlierPrice;
  return {
    amount: formatSigned(change, formatPrice),
    percent: formatSigned(change / earlierPrice, (share) => formatPercent(share, 2)),
    tone: TONES[Math.sign(change)],
  };
}

/** One candle as [label, value] pairs. `previous` is missing for the first candle of the chart. */
export function describeCandle({ open, high, low, close, volume }, previous) {
  const { amount, percent } = describeChange(close, previous?.close ?? open);
  const prices = [
    ['O', formatPrice(open)],
    ['H', formatPrice(high)],
    ['L', formatPrice(low)],
    ['C', formatPrice(close)],
    ['', `${amount} (${percent})`],
  ];
  // 0 means that Yahoo did not send the volume.
  const volumeText = volume > 0 ? formatVolume(volume) : 'ไม่มีข้อมูล';
  return { prices, volume: volumeText, tone: close >= open ? 'up' : 'down' };
}

/**
 * Whether this is the moment to enter, and at what prices. `outlook` is null when no direction is clear.
 * `prices` and `steps` are empty when there is nothing to wait for.
 */
export function describeVerdict({ reading, horizon, price, patterns, leadIndex }) {
  const tone = entryTone(reading);
  const withoutLead = { tone, outlook: null, prices: [], steps: [] };
  if (reading.phase === 'none') {
    return { ...withoutLead, word: NO_ENTRY, action: 'ยังไม่มีอะไรให้รอ', reason: 'ตอนนี้กราฟนี้ไม่มี pattern ไหนเลยใน 11 แบบ' };
  }
  if (reading.hasConflict) {
    return { ...withoutLead, word: ENTRY_AHEAD, action: 'รอก่อน', reason: 'pattern ที่เจอชี้ไปคนละทาง' };
  }
  const lead = patterns[leadIndex];
  return {
    tone,
    word: describeEntry(lead),
    outlook: describeOutlook(lead.direction, horizon),
    prices: describeEntryPrices(lead, price),
    steps: describeSteps(lead),
    ...describePhase(lead),
  };
}

/** The answer to "is this the moment to enter?". */
function describeEntry({ phase, direction }) {
  if (phase === 'confirmed') return `${ENTRY_OPEN} ${ARROWS[direction]}${DIRECTION_WORDS[direction]}`;
  if (phase === 'late') return ENTRY_MISSED;
  if (phase === 'trend') return NO_ENTRY;
  return ENTRY_AHEAD;
}

function describeOutlook(direction, { candles, seconds }) {
  if (direction === 0) return null;
  return `Pattern ชี้${DIRECTION_WORDS[direction]}ใน ${candles} แท่งถัดไป (ประมาณ ${formatDuration(seconds)})`;
}

/** How far a pattern has come on its way from forming to confirmed. */
function describeSteps({ phase, candlesHeld }) {
  if (phase === 'trend') return [];
  const lastPhase = phase === 'late' ? 'late' : 'confirmed';
  const phases = ['forming', 'waiting', 'confirming', lastPhase];
  const current = phases.indexOf(phase);
  return phases.map((step, position) => {
    const isCurrent = position === current;
    const count = isCurrent && step === 'confirming' ? ` ${candlesHeld} จาก ${CONFIRM_CANDLES}` : '';
    return { label: PHASE_WORDS[step] + count, isReached: position <= current, isCurrent };
  });
}

/** The price to wait for, or everything an open entry needs. */
function describeEntryPrices({ phase, direction, linePrice, target, stop }, price) {
  if (direction === 0) return [];
  const side = direction > 0 ? 'เหนือ' : 'ใต้';
  switch (phase) {
    case 'forming':
    case 'waiting':
      return [{ label: `${breakoutName(direction)} ต้องปิด${side}`, value: formatPrice(linePrice) }];
    case 'confirming':
      return [{ label: `${breakoutName(direction)} ต้องอยู่${side}`, value: formatPrice(linePrice) }];
    case 'confirmed':
      return [
        { label: 'ราคาตอนนี้', value: formatPrice(price) },
        { label: TARGET, value: formatPrice(target) },
        { label: STOP_LOSS, value: formatPrice(stop) },
      ];
    default:
      return [];
  }
}

/** What a pattern's phase means for someone watching it. */
export function describePhase(pattern) {
  const { phase, direction, candlesHeld, record } = pattern;
  const title = patternTitle(pattern.name);
  const closesLeft = CONFIRM_CANDLES - candlesHeld;
  const pastResult = record ? ` สัญญาณแบบนี้${GRADE_SENTENCES[record.grade]}` : '';
  const eitherWay = direction === 0 ? ' อาจทะลุขึ้นหรือลงก็ได้' : '';
  switch (phase) {
    case 'forming':
      return { action: 'รอก่อน ยังไม่ทะลุ', reason: `${title} กำลังก่อตัว${eitherWay}` };
    case 'waiting':
      return { action: 'ใกล้แล้ว แต่ยังต้องรอ', reason: `ราคาใกล้ถึงเส้นของ ${title} แล้ว${eitherWay}` };
    case 'confirming':
      return {
        action: `ทะลุแล้ว รออีก ${countOf(closesLeft, 'แท่ง')}`,
        reason: `ราคาต้องปิดเลยเส้นของ ${title} ให้ครบก่อน`,
      };
    case 'confirmed':
      return {
        action: 'ยืนยันแล้ว',
        // "Enter now" must not hide how little such a call was worth in the past.
        reason: `ราคาทะลุเส้นของ ${title} และไม่กลับเข้ามา ${CONFIRM_CANDLES} แท่งติดกัน${pastResult}`,
      };
    case 'late':
      return { action: 'ไม่ทันแล้ว รอ pattern ใหม่', reason: `${title} ยืนยันไปเกิน 5 แท่งแล้ว ราคาวิ่งไปเกินครึ่งทาง หรือชน ${STOP_LOSS} ไปแล้ว` };
    case 'trend':
      return { action: 'บอกแค่แนวโน้ม', reason: `${title} ไม่มี Breakout ให้รอ` };
  }
}

/** The prices and countdowns that matter in the current phase, as [label, value] rows. */
export function describeLevels(pattern, { price, market }, now) {
  const { direction, phase, linePrice, breakUpPrice, breakDownPrice, breakoutIndex, candlesLeft, target, stop, reward } = pattern;
  const rows = [];
  const hasBrokenOut = breakoutIndex !== null;
  if (hasBrokenOut) {
    rows.push([breakoutName(direction), formatPrice(linePrice)]);
  } else if (phase !== 'trend') {
    if (breakUpPrice !== null && direction >= 0) {
      rows.push([breakoutName(1), withDistance(breakUpPrice, price, price > breakUpPrice)]);
    }
    if (breakDownPrice !== null && direction <= 0) {
      rows.push([breakoutName(-1), withDistance(breakDownPrice, price, price < breakDownPrice)]);
    }
    rows.push(['หมดอายุในอีก', countOf(candlesLeft, 'แท่ง')]);
  }
  if (market.candleCloses !== null && market.candleCloses > now) {
    rows.push(['แท่งถัดไปปิดในอีก', formatDuration(market.candleCloses - now)]);
  }
  if (target !== null) rows.push([TARGET, formatPrice(target)]);
  if (stop !== null) rows.push([STOP_LOSS, formatPrice(stop)]);
  if (reward !== null) rows.push(['กำไรต่อความเสี่ยง 1 ส่วน', reward.toFixed(1)]);
  return rows;
}

function withDistance(level, price, isPast) {
  const distance = formatPercent(Math.abs(level - price) / price, 1);
  return `${formatPrice(level)} (${isPast ? 'เลยมา' : 'อีก'} ${distance})`;
}

/** Less than this is one mood of the market, not a fair sample of them. */
const SHORT_HISTORY_DAYS = 365;

const GRADE_SENTENCES = {
  better: 'แม่นกว่าการเดา ทั้งในข้อมูลเก่าและใหม่',
  same: 'แม่นพอ ๆ กับการเดา',
  worse: 'แม่นน้อยกว่าการเดา',
  few: 'เคยเกิดน้อยเกินไป ยังสรุปไม่ได้',
};

/** How this kind of call did in the past: bars to compare, and the sentences under them. */
export function describeEvidence(pattern, { tested }, marketName) {
  const { record, breakoutShares, range } = pattern;
  if (breakoutShares) {
    const bars = [
      { label: 'ทะลุขึ้น', share: breakoutShares.up, tone: 'up' },
      { label: 'ทะลุลง', share: breakoutShares.down, tone: 'down' },
    ];
    return { title: 'ที่ผ่านมาทะลุไปทางไหน', bars, notes: [`วัดจาก ${countOf(tested.marketCount, 'ตลาด')}`] };
  }
  if (!record) return { title: 'ยังไม่มีผลทดสอบ', bars: [], notes: ['สัญญาณแบบนี้ไม่เคยเกิดตอนทดสอบย้อนหลัง'] };

  const bars = [
    { label: 'สัญญาณนี้', share: record.hitRate, tone: 'call' },
    { label: 'เดา', share: record.guessRate, tone: 'guess' },
  ];
  const notes = [`${GRADE_SENTENCES[record.grade]} (วัดจาก ${countOf(record.cases, 'ครั้ง')} ใน ${countOf(tested.marketCount, 'ตลาด')})`];
  if (tested.historyDays < SHORT_HISTORY_DAYS) {
    notes.push(`ราคาย้อนหลังมีแค่ ${tested.historyDays} วัน ผลจึงเชื่อได้น้อยกว่ากราฟที่ใหญ่กว่า`);
  }
  if (range) notes.push('แถบแรเงาบนกราฟ: 60% ของครั้งที่ผ่านมา ราคาอยู่ในช่วงนี้');
  if (record.trades) notes.push(`ผลเฉลี่ยต่อครั้ง ${formatSigned(record.trades.averageResult, (result) => result.toFixed(2))} ต่อความเสี่ยง 1 ส่วน ยังไม่หักค่าธรรมเนียม`);
  if (tested.thisMarket) notes.push(describeOwnRecord(tested.thisMarket, marketName));
  return { title: 'ที่ผ่านมาถูกบ่อยแค่ไหน', bars, notes };
}

function describeOwnRecord({ hitRate, guessRate, cases }, marketName) {
  const rates = `ถูก ${formatPercent(hitRate)} เดาได้ ${formatPercent(guessRate)}`;
  return `เฉพาะ${marketName} รวมทุก pattern ที่ยืนยันแล้ว: ${rates} (${countOf(cases, 'ครั้ง')})`;
}

/** The checklist. `state` is done, open (still to come), failed or unknown. */
export function describeChecks(pattern, { picks, timeframe }) {
  const { phase, direction, breakoutIndex, candlesHeld, volumeRose } = pattern;
  if (phase === 'trend') return [];
  const hasBrokenOut = breakoutIndex !== null;
  return [
    { state: hasBrokenOut ? 'done' : 'open', text: 'แท่งเทียนปิดเลยเส้น' },
    {
      state: candlesHeld >= CONFIRM_CANDLES ? 'done' : 'open',
      text: `อีก ${CONFIRM_CANDLES} แท่งถัดมาไม่กลับเข้าเส้น (${candlesHeld} จาก ${CONFIRM_CANDLES})`,
    },
    checkVolume(hasBrokenOut, volumeRose),
    checkLargerTimeframe(direction, picks, timeframe),
  ];
}

function checkVolume(hasBrokenOut, volumeRose) {
  if (!hasBrokenOut) return { state: 'open', text: 'ปริมาณซื้อขายเพิ่มขึ้นตอนทะลุ' };
  if (volumeRose === null) return { state: 'unknown', text: 'ไม่มีข้อมูลปริมาณซื้อขายตอนทะลุ' };
  return volumeRose ? { state: 'done', text: 'ปริมาณซื้อขายเพิ่มขึ้นตอนทะลุ' } : { state: 'failed', text: 'ปริมาณซื้อขายไม่เพิ่มขึ้นตอนทะลุ' };
}

const TIMEFRAMES_SMALL_TO_LARGE = ['5m', '15m', '1h', '4h', '1d', '1wk'];

function checkLargerTimeframe(direction, picks, timeframe) {
  const larger = TIMEFRAMES_SMALL_TO_LARGE[TIMEFRAMES_SMALL_TO_LARGE.indexOf(timeframe) + 1];
  if (!larger) return { state: 'unknown', text: 'นี่คือกรอบเวลาใหญ่สุดแล้ว' };

  const chartName = CHART_NAMES[larger];
  const largerDirection = picks.find((pick) => pick.timeframe === larger)?.direction ?? 0;
  if (direction === 0 || largerDirection === 0) return { state: 'unknown', text: `${chartName}ยังไม่มีทิศทางชัดเจน` };
  if (largerDirection === direction) return { state: 'done', text: `${chartName}ไปทางเดียวกัน` };
  return { state: 'failed', text: `${chartName}ไปคนละทาง` };
}

/** The reminder at the bottom of the page. */
export function describeTest(tested) {
  const advice = 'ใช้เป็นไอเดียไปตรวจสอบต่อ ไม่ใช่สัญญาณให้ทำตาม และไม่ใช่คำแนะนำการลงทุน';
  const markets = countOf(tested.marketCount, 'ตลาด');
  const finding =
    tested.betterCount === 0
      ? `จากการทดสอบ ${markets} ไม่มี pattern ไหนในกรอบเวลานี้ที่ชนะการเดาชัดเจน`
      : `จากการทดสอบ ${markets} มี ${formatCount(tested.betterCount)} สัญญาณในกรอบเวลานี้ที่ชนะการเดาชัดเจน`;
  return `${finding} ${advice}`;
}
