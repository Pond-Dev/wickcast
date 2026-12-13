/** Smallest first. */
export const TIMEFRAMES = ['5m', '15m', '1h', '4h', '1d', '1wk'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

/**
 * The ones that Auto and the alerts choose from. Smaller candles would make Auto jump: replayed over one week of gold,
 * it changed its pick 71 times with 5m and 15m, and 7 times without.
 */
export const AUTO_TIMEFRAMES: Timeframe[] = ['1h', '4h', '1d', '1wk'];

export const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

export const CANDLE_SECONDS: Record<Timeframe, number> = {
  '5m': 5 * MINUTE,
  '15m': 15 * MINUTE,
  '1h': HOUR,
  '4h': 4 * HOUR,
  '1d': DAY,
  '1wk': WEEK,
};
