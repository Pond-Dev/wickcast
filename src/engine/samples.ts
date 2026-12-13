import { maxHoldOf } from './follow.ts';
import { readChart } from './reading.ts';
import type { Candle, Chart, Direction, TrackedPattern } from './types.ts';

/** How many candles ahead a call speaks for. */
export const HORIZON_CANDLES = 10;
/** Earlier candles have too little history behind them to judge. */
const WARM_UP_CANDLES = 30;
const ANSWER_WARM_UP_CANDLES = 150;
/** Trades with a stop closer than this, in ATRs, are skipped: a tiny risk would blow up the result. */
const MIN_RISK_ATR = 0.2;

/** forming = seen, no breakout yet. breakout = first close past the line. confirmed = two more closes held. */
export type Stage = 'forming' | 'breakout' | 'confirmed';

/** One call made in the past, and how it turned out. */
export interface Sample {
  key: string;
  index: number;
  time: number;
  wasRight: boolean;
  /** How often this market moved that way over any 10 candles: what guessing would score. */
  guessRate: number;
  /** Price after the call, candle by candle, in ATRs. Positive = the predicted way. */
  path: number[];
  /** What the planned trade made, as a multiple of its risk. Null when there was no trade. */
  tradeResult: number | null;
}

export const sampleKey = (name: string, direction: Direction, stage: Stage): string =>
  `${name}|${direction > 0 ? 'up' : 'down'}|${stage}`;

/** Every call each pattern made: when it appeared, broke out and was confirmed. */
export function patternSamples(chart: Chart, patterns: TrackedPattern[]): Sample[] {
  const { candles, atr } = chart;
  const guessRates = measureGuessRates(candles);
  const samples: Sample[] = [];

  const addCall = (name: string, stage: Stage, index: number, direction: Direction, tradeResult: number | null) => {
    if (index < WARM_UP_CANDLES || index + HORIZON_CANDLES >= candles.length) return;
    const { time, close } = candles[index];
    const after = candles.slice(index + 1, index + 1 + HORIZON_CANDLES);
    const path = after.map((candle) => ((candle.close - close) * direction) / atr[index]);
    samples.push({
      key: sampleKey(name, direction, stage),
      index,
      time,
      wasRight: path[HORIZON_CANDLES - 1] > 0,
      guessRate: direction > 0 ? guessRates.up : guessRates.down,
      path,
      tradeResult,
    });
  };

  for (const pattern of patterns) {
    const { setup, progress, isRenewal } = pattern;
    if (!isRenewal && setup.direction !== 0) addCall(setup.name, 'forming', setup.readyIndex, setup.direction, null);
    if (progress.breakoutIndex !== null) addCall(setup.name, 'breakout', progress.breakoutIndex, progress.direction, null);
    if (progress.confirmedIndex !== null) {
      addCall(setup.name, 'confirmed', progress.confirmedIndex, progress.direction, simulateTrade(chart, pattern));
    }
  }
  return samples;
}

/** The app's final up or down answer, taken every 10 candles through history. Its key is the phase. */
export function answerSamples(chart: Chart, patterns: TrackedPattern[]): Sample[] {
  const { candles } = chart;
  const guessRates = measureGuessRates(candles);
  const samples: Sample[] = [];
  for (let index = ANSWER_WARM_UP_CANDLES; index + HORIZON_CANDLES < candles.length; index += HORIZON_CANDLES) {
    const { direction, phase } = readChart(chart, patterns, index);
    if (direction === 0) continue;
    const move = candles[index + HORIZON_CANDLES].close - candles[index].close;
    samples.push({
      key: phase,
      index,
      time: candles[index].time,
      wasRight: move * direction > 0,
      guessRate: direction > 0 ? guessRates.up : guessRates.down,
      path: [],
      tradeResult: null,
    });
  }
  return samples;
}

function measureGuessRates(candles: Candle[]): { up: number; down: number } {
  const count = candles.length - HORIZON_CANDLES;
  let rises = 0;
  let falls = 0;
  for (let i = 0; i < count; i++) {
    const move = candles[i + HORIZON_CANDLES].close - candles[i].close;
    if (move > 0) rises++;
    if (move < 0) falls++;
  }
  return { up: rises / count, down: falls / count };
}

/** Enters at the open after confirmation and leaves at the stop, the target or the time limit. Costs are not included. */
function simulateTrade({ candles, atr }: Chart, { setup, progress }: TrackedPattern): number | null {
  const { direction, stop } = progress;
  const target = progress.target!;
  const confirmedIndex = progress.confirmedIndex!;
  const entryIndex = confirmedIndex + 1;
  if (entryIndex >= candles.length) return null;

  const entry = candles[entryIndex].open;
  const risk = (entry - stop) * direction;
  const reward = (target - entry) * direction;
  if (risk < MIN_RISK_ATR * atr[confirmedIndex] || reward <= 0) return null;

  const past = (price: number, level: number) => (price - level) * direction;
  const lastIndex = confirmedIndex + maxHoldOf(setup);
  for (let i = entryIndex; i < candles.length; i++) {
    const { open, high, low, close } = candles[i];
    const bestPrice = direction > 0 ? high : low;
    const worstPrice = direction > 0 ? low : high;
    // Price can jump over the stop between candles, so the loss may be larger than planned.
    if (past(open, stop) <= 0) return past(open, entry) / risk;
    if (past(worstPrice, stop) <= 0) return -1;
    if (past(bestPrice, target) >= 0) return reward / risk;
    if (i === lastIndex) return past(close, entry) / risk;
  }
  return null;
}
