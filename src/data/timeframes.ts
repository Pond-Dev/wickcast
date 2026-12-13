/** The charts on the page, smallest first. */
export const TIMEFRAMES = ['5m', '15m', '1h', '4h'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

/** Daily candles have no chart. They only give yesterday's close. */
export type CandleSize = Timeframe | '1d';

/**
 * The ones that Auto and the alerts choose from. Smaller candles would make Auto jump: replayed over one week of gold,
 * it changed its pick 101 times with 5m and 15m, and 8 times without.
 */
export const AUTO_TIMEFRAMES: Timeframe[] = ['1h', '4h'];

export const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

export const CANDLE_SECONDS: Record<CandleSize, number> = {
  '5m': 5 * MINUTE,
  '15m': 15 * MINUTE,
  '1h': HOUR,
  '4h': 4 * HOUR,
  '1d': DAY,
};
