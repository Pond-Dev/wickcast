export const TIMEFRAMES = ['15m', '1h', '4h', '1d', '1wk'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

/** Smallest first. 15m is left out: 60 days of history is too short to measure how often a pattern works. */
export const AUTO_TIMEFRAMES: Timeframe[] = ['1h', '4h', '1d', '1wk'];

export const MINUTE = 60;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

export const CANDLE_SECONDS: Record<Timeframe, number> = {
  '15m': 15 * MINUTE,
  '1h': HOUR,
  '4h': 4 * HOUR,
  '1d': DAY,
  '1wk': WEEK,
};
