const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** Above this price, cents are noise. */
const WHOLE_NUMBERS_FROM = 10_000;

export const MARKET_NAMES = { gold: 'Gold', bitcoin: 'Bitcoin' };

export const MARKET_SOURCES = { gold: 'COMEX future, Yahoo Finance', bitcoin: 'US dollars, Yahoo Finance' };

export const TIMEFRAME_LABELS = { '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1D', '1wk': '1W' };

export const CANDLE_NAMES = { '15m': '15-minute', '1h': '1-hour', '4h': '4-hour', '1d': 'daily', '1wk': 'weekly' };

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

export const plural = (count, word) => `${formatCount(count)} ${word}${count === 1 ? '' : 's'}`;

/** A length of time in its largest fitting unit, such as "45 min" or "3 days". */
export function formatDuration(seconds) {
  if (seconds < HOUR) return `${Math.max(1, Math.round(seconds / MINUTE))} min`;
  if (seconds < 2 * DAY) return plural(Math.round(seconds / HOUR), 'hour');
  if (seconds < 5 * WEEK) return plural(Math.round(seconds / DAY), 'day');
  return plural(Math.round(seconds / WEEK), 'week');
}

/** A moment in the viewer's own time zone, such as "Mon 14 Dec, 06:00". */
export function formatMoment(unixSeconds) {
  return new Date(unixSeconds * 1000).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
