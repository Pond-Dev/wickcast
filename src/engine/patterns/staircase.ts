import { levelLine } from '../indicators.ts';
import type { Chart, Setup, Swing } from '../types.ts';
import { MAX_LENGTH, STOP_ROOM } from './shared.ts';

const SWINGS_NEEDED = 6;
const MIN_LENGTH = 10;
/** How much higher each high and low must be than the one before, in ATRs. */
const MIN_STEP_ATR = 0.3;

/** Three higher highs and three higher lows: a rising trend. It has no breakout and no target. */
export function findStaircases(chart: Chart, swings: Swing[]): Setup[] {
  const setups: Setup[] = [];
  for (let end = SWINGS_NEEDED; end <= swings.length; end++) {
    const setup = toStaircase(chart, swings.slice(end - SWINGS_NEEDED, end));
    if (setup) setups.push(setup);
  }
  return setups;
}

function toStaircase({ atr }: Chart, steps: Swing[]): Setup | null {
  const first = steps[0];
  const last = steps[SWINGS_NEEDED - 1];
  const length = last.index - first.index;
  if (length < MIN_LENGTH || length > MAX_LENGTH) return null;

  const minStep = MIN_STEP_ATR * atr[last.index];
  // Highs and lows alternate, so the previous swing of the same kind is two back.
  const keepsRising = steps.slice(2).every((step, twoBack) => step.price - steps[twoBack].price >= minStep);
  if (!keepsRising) return null;

  const lastLow = last.kind === 'low' ? last : steps[SWINGS_NEEDED - 2];
  return {
    pattern: 'staircase',
    name: 'Ascending staircase',
    family: 'rising-stairs',
    direction: 1,
    startIndex: first.index,
    endIndex: last.index,
    readyIndex: last.knownAt,
    expiryIndex: last.index + Math.max(15, Math.floor(length / 2)),
    breakUp: null,
    breakDown: null,
    cancelAbove: null,
    cancelBelow: levelLine(lastLow.price),
    stopIfUp: lastLow.price - STOP_ROOM * atr[last.knownAt],
    stopIfDown: lastLow.price,
    height: 0,
    quality: 0.6,
    outline: steps.map((step) => [step.index, step.price]),
    edges: [],
  };
}
