const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** Above this price, cents are noise. */
const WHOLE_NUMBERS_FROM = 10_000;

export const MARKET_NAMES = { gold: 'ทองคำ', bitcoin: 'บิตคอยน์' };

export const MARKET_SOURCES = { gold: 'ฟิวเจอร์ส COMEX จาก Yahoo Finance', bitcoin: 'เทียบดอลลาร์สหรัฐ จาก Yahoo Finance' };

export const TIMEFRAME_LABELS = { '5m': '5m', '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1D', '1wk': '1W' };

export const CHART_NAMES = {
  '5m': 'กราฟ 5 นาที',
  '15m': 'กราฟ 15 นาที',
  '1h': 'กราฟ 1 ชั่วโมง',
  '4h': 'กราฟ 4 ชั่วโมง',
  '1d': 'กราฟรายวัน',
  '1wk': 'กราฟรายสัปดาห์',
};

/** Thai names with the years of the rest of the world: 2026, not 2569. */
export const DATE_LOCALE = 'th-TH-u-ca-gregory';

export function formatPrice(price) {
  const digits = Math.abs(price) >= WHOLE_NUMBERS_FROM ? 0 : 2;
  return price.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export const formatPercent = (fraction, digits = 0) => `${(fraction * 100).toFixed(digits)}%`;

/** Puts the sign in front, with a minus as wide as the plus so that columns line up. */
export const formatSigned = (value, format) => `${value < 0 ? '−' : '+'}${format(Math.abs(value))}`;

/** A large count in short, such as "123.58K". */
export const formatVolume = (volume) => volume.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 });

export const formatCount = (count) => count.toLocaleString('en-US');

export const countOf = (count, unit) => `${formatCount(count)} ${unit}`;

/** A length of time in its largest fitting unit, such as "45 นาที" or "3 วัน". */
export function formatDuration(seconds) {
  if (seconds < HOUR) return countOf(Math.max(1, Math.round(seconds / MINUTE)), 'นาที');
  if (seconds < 2 * DAY) return countOf(Math.round(seconds / HOUR), 'ชั่วโมง');
  if (seconds < 5 * WEEK) return countOf(Math.round(seconds / DAY), 'วัน');
  return countOf(Math.round(seconds / WEEK), 'สัปดาห์');
}

/** A moment in the viewer's own time zone, such as "จันทร์ 14 ธ.ค. 06:00". */
export function formatMoment(unixSeconds) {
  return new Date(unixSeconds * 1000).toLocaleString(DATE_LOCALE, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
