/** Every sentence on the page that depends on the answer, in Thai. No drawing here, so all of it can be tested. */
import { CHART_NAMES, countOf, formatCount, formatDuration, formatMoment, formatPercent, formatPrice, formatSigned, formatVolume } from './format.js';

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
const NOT_TESTED = 'ยังไม่มีผลทดสอบ';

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

/** Whether this is the moment to enter, and what to wait for until then. */
export function describeVerdict({ reading, patterns, leadIndex }) {
  const tone = entryTone(reading);
  if (reading.phase === 'none') return { tone, word: NO_ENTRY, advice: 'ไม่มี pattern ในกราฟนี้' };
  if (reading.hasConflict) return { tone, word: ENTRY_AHEAD, advice: 'รอก่อน pattern ที่เจอชี้ไปคนละทาง' };
  const lead = patterns[leadIndex];
  return { tone, word: describeEntry(lead), advice: describeAdvice(lead) };
}

/** The answer to "is this the moment to enter?". */
function describeEntry({ phase, direction }) {
  if (phase === 'confirmed') return `${ENTRY_OPEN} ${ARROWS[direction]}${DIRECTION_WORDS[direction]}`;
  if (phase === 'late') return ENTRY_MISSED;
  if (phase === 'trend') return NO_ENTRY;
  return ENTRY_AHEAD;
}

function describeAdvice(pattern) {
  const { phase, direction, candlesHeld } = pattern;
  switch (phase) {
    case 'forming':
    case 'waiting':
      return direction === 0 ? 'รอแท่งปิดเลยเส้น Breakout ▲ หรือ ▼' : `รอแท่ง${closePastLine(pattern)}`;
    case 'confirming':
      return `ทะลุแล้ว รอ${closePastLine(pattern)} อีก ${countOf(CONFIRM_CANDLES - candlesHeld, 'แท่ง')}`;
    case 'confirmed':
      return `ยืนยันครบ ${CONFIRM_CANDLES} แท่งแล้ว`;
    case 'late':
      return 'ไม่ทันแล้ว รอ pattern ใหม่';
    case 'trend':
      return 'เป็นแค่แนวโน้ม ไม่มี Breakout ให้รอ';
  }
}

const closePastLine = ({ direction, linePrice }) => `ปิด${direction > 0 ? 'เหนือ' : 'ใต้'} ${formatPrice(linePrice)}`;

/** How fresh the price is, or when trading starts again. */
export function describeMarketStatus({ priceTime, market }) {
  if (market.isOpen) return `ราคาเมื่อ ${formatMoment(priceTime)}`;
  return market.opensAt === null ? 'ตลาดปิด' : `ตลาดปิด เปิดอีกที ${formatMoment(market.opensAt)}`;
}

/** What an entry needs: the prices, the next moment anything can change, and how often such a call was right. */
export function describeLevels(pattern, { market }, now) {
  const { direction, linePrice, breakUpPrice, breakDownPrice, breakoutIndex, target, stop, record } = pattern;
  const rows = [];
  if (breakoutIndex !== null) {
    rows.push([breakoutName(direction), formatPrice(linePrice)]);
  } else {
    if (breakUpPrice !== null && direction >= 0) rows.push([breakoutName(1), formatPrice(breakUpPrice)]);
    if (breakDownPrice !== null && direction <= 0) rows.push([breakoutName(-1), formatPrice(breakDownPrice)]);
  }
  if (target !== null) rows.push([TARGET, formatPrice(target)]);
  if (stop !== null) rows.push([STOP_LOSS, formatPrice(stop)]);
  if (market.candleCloses !== null && market.candleCloses > now) {
    rows.push(['แท่งถัดไปปิดในอีก', formatDuration(market.candleCloses - now)]);
  }
  if (direction !== 0) {
    rows.push(['เคยถูก', record ? `${formatPercent(record.hitRate)} (เดา ${formatPercent(record.guessRate)})` : NOT_TESTED]);
  }
  return rows;
}

/** Useful to know, but not needed to find an entry. */
export function describeExtraLevels({ phase, candlesLeft, reward }) {
  const rows = [];
  if (candlesLeft !== null && phase !== 'trend') rows.push(['หมดอายุในอีก', countOf(candlesLeft, 'แท่ง')]);
  if (reward !== null) rows.push(['กำไรต่อความเสี่ยง 1 ส่วน', reward.toFixed(1)]);
  return rows;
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
  if (!record) return { title: NOT_TESTED, bars: [], notes: ['สัญญาณแบบนี้ไม่เคยเกิดตอนทดสอบย้อนหลัง'] };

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

const TIMEFRAMES_SMALL_TO_LARGE = ['5m', '15m', '1h', '4h'];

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
