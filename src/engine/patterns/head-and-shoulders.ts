import { fitLine, levelLine, priceAt } from '../indicators.ts';
import type { Chart, Setup, Swing } from '../types.ts';
import { MAX_LENGTH, STOP_ROOM, limitToUnit, volumeFades } from './shared.ts';

const SWINGS_NEEDED = 6;
const MIN_LENGTH = 12;
const MIN_HEIGHT_ATR = 3;
/** Fractions of the height from the neckline to the head. */
const MIN_HEAD_ABOVE_SHOULDERS = 0.15;
const MAX_SHOULDER_DIFFERENCE = 0.3;
const MAX_NECKLINE_TILT = 0.3;
const MIN_SHOULDER_HEIGHT = 0.25;
const CANCEL_ABOVE_SHOULDER = 0.1;
/** Length of the right side divided by the left side. */
const MIN_BALANCE = 0.4;
const MAX_BALANCE = 2.5;

/** A high between two lower highs, after a rise. Breaks down through the neckline. The article has no upside-down version. */
export function findHeadAndShoulders(chart: Chart, swings: Swing[]): Setup[] {
  const setups: Setup[] = [];
  for (let end = SWINGS_NEEDED; end <= swings.length; end++) {
    const setup = toHeadAndShoulders(chart, swings.slice(end - SWINGS_NEEDED, end));
    if (setup) setups.push(setup);
  }
  return setups;
}

function toHeadAndShoulders({ candles, atr }: Chart, swings: Swing[]): Setup | null {
  const [before, leftShoulder, leftDip, head, rightDip, rightShoulder] = swings;
  if (rightShoulder.kind !== 'high') return null;

  const length = rightShoulder.index - leftShoulder.index;
  if (length < MIN_LENGTH || length > MAX_LENGTH) return null;

  const neckline = fitLine([leftDip, rightDip]);
  const aboveNeckline = (swing: Swing) => swing.price - priceAt(neckline, swing.index);
  const height = aboveNeckline(head);
  if (height < MIN_HEIGHT_ATR * atr[head.index]) return null;
  if (head.price - Math.max(leftShoulder.price, rightShoulder.price) < MIN_HEAD_ABOVE_SHOULDERS * height) return null;
  if (Math.abs(leftDip.price - rightDip.price) > MAX_NECKLINE_TILT * height) return null;
  if (Math.min(aboveNeckline(leftShoulder), aboveNeckline(rightShoulder)) < MIN_SHOULDER_HEIGHT * height) return null;

  const shoulderDifference = Math.abs(leftShoulder.price - rightShoulder.price);
  if (shoulderDifference > MAX_SHOULDER_DIFFERENCE * height) return null;

  const balance = (rightShoulder.index - head.index) / (head.index - leftShoulder.index);
  if (balance < MIN_BALANCE || balance > MAX_BALANCE) return null;

  const roseBefore = before.price <= Math.min(leftDip.price, rightDip.price);
  if (!roseBefore) return null;

  const readyIndex = rightShoulder.knownAt;
  const expiryIndex = rightShoulder.index + Math.max(10, Math.round(length * 0.6));
  const quality =
    0.6 +
    0.2 * (1 - shoulderDifference / (MAX_SHOULDER_DIFFERENCE * height)) +
    (volumeFades(candles, leftShoulder.index, rightShoulder.index) ? 0.2 : 0.05);
  return {
    pattern: 'head-and-shoulders',
    name: 'Head and shoulders',
    family: 'top',
    direction: -1,
    startIndex: leftShoulder.index,
    endIndex: rightShoulder.index,
    readyIndex,
    expiryIndex,
    breakUp: null,
    breakDown: neckline,
    cancelAbove: levelLine(rightShoulder.price + CANCEL_ABOVE_SHOULDER * height),
    cancelBelow: null,
    stopIfUp: rightDip.price,
    stopIfDown: rightShoulder.price + STOP_ROOM * atr[readyIndex],
    height,
    quality: limitToUnit(quality),
    outline: swings.map((swing) => [swing.index, swing.price]),
    edges: [[leftShoulder.index, priceAt(neckline, leftShoulder.index), expiryIndex, priceAt(neckline, expiryIndex)]],
  };
}
