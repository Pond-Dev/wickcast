/** 1 = up, -1 = down, 0 = either way or unknown. */
export type Direction = -1 | 0 | 1;

export interface Candle {
  /** When the candle opened, in unix seconds. */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** Closed candles with their average true range, the yardstick every rule measures in. */
export interface Chart {
  candles: Candle[];
  atr: number[];
}

/** A local top or bottom. */
export interface Swing {
  index: number;
  price: number;
  kind: 'high' | 'low';
  /** The candle at which this swing could first be recognised. Always after `index`. */
  knownAt: number;
}

/** A straight line across the chart: price = intercept + slope * candle index. */
export interface Line {
  intercept: number;
  slope: number;
}

/** The 11 patterns of the source article. */
export type PatternId =
  | 'staircase'
  | 'ascending-triangle'
  | 'descending-triangle'
  | 'symmetrical-triangle'
  | 'flag'
  | 'wedge'
  | 'double-top'
  | 'double-bottom'
  | 'head-and-shoulders'
  | 'rounded'
  | 'cup-and-handle';

/** Patterns of one family over the same candles are readings of the same thing, so only one is kept. */
export type Family = 'line' | 'top' | 'bottom' | 'rising-stairs' | 'falling-stairs';

/** A pattern as it looked at candle `readyIndex`, before anything that came later. */
export interface Setup {
  pattern: PatternId;
  name: string;
  family: Family;
  /** Where the pattern says price will go. */
  direction: Direction;
  startIndex: number;
  endIndex: number;
  /** The candle at which the pattern was complete enough to recognise. */
  readyIndex: number;
  /** Without a breakout by this candle, the pattern is dropped. */
  expiryIndex: number;
  /** A close above / below these lines is a breakout. Null when that side is not one. */
  breakUp: Line | null;
  breakDown: Line | null;
  /** A close above / below these lines cancels the pattern. */
  cancelAbove: Line | null;
  cancelBelow: Line | null;
  stopIfUp: number;
  stopIfDown: number;
  /** Distance from the breakout to the profit target. 0 = the pattern has no target. */
  height: number;
  /** How clean the shape is, from 0 to 1. */
  quality: number;
  /** The shape to draw: connected [index, price] points. */
  outline: [number, number][];
  /** Straight edges to draw: [fromIndex, fromPrice, toIndex, toPrice]. */
  edges: [number, number, number, number][];
}

export type Outcome = 'target' | 'stop' | 'failed' | 'expired' | 'cancelled' | 'replaced' | 'timeout';

/** What happened to a setup after it was ready. Each index stays null until its event happens. */
export interface Progress {
  direction: Direction;
  breakoutIndex: number | null;
  breakoutPrice: number | null;
  target: number | null;
  stop: number;
  confirmedIndex: number | null;
  endIndex: number | null;
  outcome: Outcome | null;
}

export interface TrackedPattern {
  setup: Setup;
  progress: Progress;
  /** True when this only refines an earlier reading of the same pattern. */
  isRenewal: boolean;
}

/** Where an open pattern stands. `trend` is for staircases, which have no breakout to wait for. */
export type Phase = 'forming' | 'waiting' | 'confirming' | 'confirmed' | 'late' | 'trend';
