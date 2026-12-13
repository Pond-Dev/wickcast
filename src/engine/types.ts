export type Dir = -1 | 0 | 1;

export interface Candle {
  /** Bar open time, unix seconds. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface Pivot {
  i: number;
  p: number;
  /** 1 = swing high, -1 = swing low. */
  kind: 1 | -1;
  /** Bar at which the swing became known. Always later than `i`. */
  at: number;
}

/** value(i) = base + slope * i */
export interface Line {
  base: number;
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

export type Family = 'line' | 'top' | 'bottom' | 'stair-up' | 'stair-down';

/** A pattern as it was known at bar `ready`, before anything that came later. */
export interface Setup {
  pattern: PatternId;
  name: string;
  family: Family;
  /** Direction the pattern predicts. 0 = either way (symmetrical triangle without a trend). */
  expect: Dir;
  start: number;
  last: number;
  ready: number;
  expiry: number;
  /** A close above `up` / below `down` is a breakout. Null = that side does not trigger. */
  up: Line | null;
  down: Line | null;
  /** A close beyond these cancels the pattern. */
  voidUp: Line | null;
  voidDown: Line | null;
  stopUp: number;
  stopDown: number;
  /** Pattern height, used for the profit target. 0 = the pattern has no target. */
  height: number;
  /** 0..1, how clean the shape is. */
  quality: number;
  /** Outline for the chart: connected points and straight edges, in [bar, price]. */
  outline: [number, number][];
  edges: [number, number, number, number][];
}

export type Outcome = 'target' | 'stop' | 'failed' | 'expired' | 'void' | 'replaced' | 'timeout';

/** What happened to a setup after `ready`, up to the last bar available. */
export interface Life {
  dir: Dir;
  broke: number | null;
  level: number;
  target: number | null;
  stop: number;
  confirmed: number | null;
  end: number | null;
  outcome: Outcome | null;
}

export interface Tracked {
  setup: Setup;
  life: Life;
  /** True when this setup only refines an earlier one of the same pattern. */
  renewal: boolean;
}

export type Phase = 'ready' | 'confirming' | 'waiting' | 'forming' | 'late' | 'trend';
