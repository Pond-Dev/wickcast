import { HORIZON_CANDLES, type Sample } from './samples.ts';

/** Fewer calls than this say nothing either way. */
const MIN_EARLY_CASES = 100;
const MIN_RECENT_CASES = 30;
/** Edges measured in standard errors: 2 is unlikely to be luck. */
const CLEAR_Z_SCORE = 2;
const REPEATED_Z_SCORE = 1;

export interface Score {
  cases: number;
  hitRate: number;
  guessRate: number;
  /** hitRate - guessRate */
  edge: number;
  /** Edge in standard errors, counting calls made in the same period as one. */
  zScore: number;
}

/** better / worse = than guessing. few = too few cases to tell. */
export type Grade = 'better' | 'same' | 'worse' | 'few';

export interface PatternRecord extends Score {
  /** The same measure on the older and the newer part of history. */
  early: Score;
  recent: Score;
  trades: { count: number; averageResult: number; winRate: number } | null;
  /** Price after the call, per candle, in ATRs: the middle case and the range that holds the middle 60%. */
  path: { low: number[]; middle: number[]; high: number[] };
  grade: Grade;
}

export function summarize(samples: Sample[], isRecent: (sample: Sample) => boolean, periodSeconds: number): PatternRecord {
  const all = scoreSamples(samples, periodSeconds);
  const early = scoreSamples(samples.filter((sample) => !isRecent(sample)), periodSeconds);
  const recent = scoreSamples(samples.filter(isRecent), periodSeconds);
  return {
    ...roundScore(all),
    early: roundScore(early),
    recent: roundScore(recent),
    trades: summarizeTrades(samples),
    path: {
      low: pathQuantile(samples, 0.2),
      middle: pathQuantile(samples, 0.5),
      high: pathQuantile(samples, 0.8),
    },
    grade: gradeOf(all, early, recent),
  };
}

export function scoreSamples(samples: Sample[], periodSeconds: number): Score {
  if (samples.length === 0) return { cases: 0, hitRate: 0, guessRate: 0, edge: 0, zScore: 0 };
  const hitRate = average(samples.map((sample) => Number(sample.wasRight)));
  const guessRate = average(samples.map((sample) => sample.guessRate));
  const edge = hitRate - guessRate;
  const error = standardError(samples, edge, periodSeconds);
  return { cases: samples.length, hitRate, guessRate, edge, zScore: error > 0 ? edge / error : 0 };
}

/**
 * Markets move together, so calls from the same weeks are not independent.
 * Adding up the surprises inside each period first keeps one busy week from looking like many proofs.
 */
function standardError(samples: Sample[], edge: number, periodSeconds: number): number {
  const surpriseByPeriod = new Map<number, number>();
  for (const sample of samples) {
    const period = Math.floor(sample.time / periodSeconds);
    const surprise = Number(sample.wasRight) - sample.guessRate - edge;
    surpriseByPeriod.set(period, (surpriseByPeriod.get(period) ?? 0) + surprise);
  }
  const periods = surpriseByPeriod.size;
  if (periods < 2) return Infinity;

  let sumOfSquares = 0;
  for (const surprise of surpriseByPeriod.values()) sumOfSquares += surprise * surprise;
  return (Math.sqrt(sumOfSquares) / samples.length) * Math.sqrt(periods / (periods - 1));
}

/**
 * "better" must hold twice: clearly on the older data, and again on newer data it was not picked from.
 * With well over a hundred pattern and timeframe pairs, a single test would pass a few by luck.
 */
export function gradeOf(all: Score, early: Score, recent: Score): Grade {
  if (early.cases < MIN_EARLY_CASES || recent.cases < MIN_RECENT_CASES) return 'few';
  if (early.zScore >= CLEAR_Z_SCORE && recent.zScore >= REPEATED_Z_SCORE) return 'better';
  if (all.zScore <= -CLEAR_Z_SCORE) return 'worse';
  return 'same';
}

function summarizeTrades(samples: Sample[]): PatternRecord['trades'] {
  const results = samples.map((sample) => sample.tradeResult).filter((result) => result !== null);
  if (results.length === 0) return null;
  const wins = results.filter((result) => result > 0);
  return { count: results.length, averageResult: round(average(results), 3), winRate: round(wins.length / results.length, 4) };
}

/** For each candle after the call, the price move that `quantile` of all cases stayed below. */
function pathQuantile(samples: Sample[], quantile: number): number[] {
  const paths = samples.map((sample) => sample.path).filter((path) => path.length > 0);
  return Array.from({ length: HORIZON_CANDLES }, (_, step) => {
    if (paths.length === 0) return 0;
    const moves = paths.map((path) => path[step]).sort((first, second) => first - second);
    return round(moves[Math.floor(quantile * moves.length)], 3);
  });
}

const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

const roundScore = ({ cases, hitRate, guessRate, edge, zScore }: Score): Score => ({
  cases,
  hitRate: round(hitRate, 4),
  guessRate: round(guessRate, 4),
  edge: round(edge, 4),
  zScore: round(zScore, 2),
});
