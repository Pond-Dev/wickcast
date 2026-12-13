import { fitCurve, levelLine, type Curve } from '../indicators.ts';
import type { Chart, Setup, Swing } from '../types.ts';
import { MAX_LENGTH, STOP_ROOM, limitToUnit, outlineOf } from './shared.ts';

const MIN_CUP_LENGTH = 20;
const MIN_DEPTH_ATR = 4;
const MIN_FIT = 0.65;
/** The cup must turn near its middle. Fractions of its length. */
const EARLIEST_TURN = 0.3;
const LATEST_TURN = 0.7;
const MAX_HANDLE_LENGTH = 0.4;
/** Fractions of the cup's depth. */
const MAX_RIM_DIFFERENCE = 0.2;
const MIN_HANDLE_DIP = 0.1;
const MAX_HANDLE_DIP = 0.5;
const SMALL_HANDLE_DIP = 0.35;
/** How many swings before the handle the left rim may be. */
const MAX_SWINGS_BACK = 17;

interface Cup {
  leftRim: Swing;
  rightRim: Swing;
  bottom: number;
}

/** A U that returns to the price where it began, then a smaller dip. Breaks up through the rim. */
export function findCupsAndHandles(chart: Chart, swings: Swing[]): Setup[] {
  const setups: Setup[] = [];
  for (let handleAt = 3; handleAt < swings.length; handleAt++) {
    if (swings[handleAt].kind !== 'low') continue;
    const setup = findCupBeforeHandle(chart, swings, handleAt);
    if (setup) setups.push(setup);
  }
  return setups;
}

/** Tries each earlier high as the left rim, nearest first, until a high inside the cup rises above the rim. */
function findCupBeforeHandle(chart: Chart, swings: Swing[], handleAt: number): Setup | null {
  const handle = swings[handleAt];
  const rightRim = swings[handleAt - 1];
  const earliest = Math.max(0, handleAt - MAX_SWINGS_BACK);
  for (let leftAt = handleAt - 3; leftAt >= earliest; leftAt -= 2) {
    const leftRim = swings[leftAt];
    if (rightRim.index - leftRim.index > MAX_LENGTH) return null;

    const inside = swings.slice(leftAt + 1, handleAt - 1);
    const highestInside = Math.max(...pricesOf(inside, 'high'));
    if (highestInside > Math.min(leftRim.price, rightRim.price)) return null;

    const bottom = Math.min(...pricesOf(inside, 'low'));
    const setup = toCupAndHandle(chart, { leftRim, rightRim, bottom }, handle);
    if (setup) return setup;
  }
  return null;
}

const pricesOf = (swings: Swing[], kind: Swing['kind']): number[] =>
  swings.filter((swing) => swing.kind === kind).map((swing) => swing.price);

function toCupAndHandle({ candles, atr }: Chart, { leftRim, rightRim, bottom }: Cup, handle: Swing): Setup | null {
  const cupLength = rightRim.index - leftRim.index;
  const depth = Math.min(leftRim.price, rightRim.price) - bottom;
  if (cupLength < MIN_CUP_LENGTH || depth < MIN_DEPTH_ATR * atr[rightRim.index]) return null;
  if (Math.abs(leftRim.price - rightRim.price) > MAX_RIM_DIFFERENCE * depth) return null;

  const handleDip = (rightRim.price - handle.price) / depth;
  if (handleDip < MIN_HANDLE_DIP || handleDip > MAX_HANDLE_DIP) return null;
  if (handle.index - rightRim.index > MAX_HANDLE_LENGTH * cupLength) return null;

  const curve = fitCurve(candles, leftRim.index, rightRim.index);
  if (!looksLikeCup(curve)) return null;

  const rim = Math.max(leftRim.price, rightRim.price);
  const readyIndex = handle.knownAt;
  const expiryIndex = handle.index + Math.max(10, Math.floor(cupLength / 2));
  const quality = 0.5 + (curve.fit - MIN_FIT) * 1.2 + (handleDip < SMALL_HANDLE_DIP ? 0.1 : 0);
  return {
    pattern: 'cup-and-handle',
    name: 'Cup and handle',
    family: 'bottom',
    direction: 1,
    startIndex: leftRim.index,
    endIndex: handle.index,
    readyIndex,
    expiryIndex,
    breakUp: levelLine(rim),
    breakDown: null,
    cancelAbove: null,
    cancelBelow: levelLine(handle.price),
    stopIfUp: handle.price - STOP_ROOM * atr[readyIndex],
    stopIfDown: rim,
    height: depth,
    quality: limitToUnit(quality),
    outline: [...outlineOf(curve, leftRim.index, cupLength), [handle.index, handle.price]],
    edges: [[leftRim.index, rim, expiryIndex, rim]],
  };
}

const looksLikeCup = ({ curvature, fit, turningPoint }: Curve): boolean =>
  curvature > 0 && fit >= MIN_FIT && turningPoint >= EARLIEST_TURN && turningPoint <= LATEST_TURN;
