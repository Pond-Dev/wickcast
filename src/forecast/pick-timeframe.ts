import { AUTO_TIMEFRAMES, type Timeframe } from '../data/timeframes.ts';
import type { Reading } from '../engine/reading.ts';
import type { Grade, PatternRecord } from '../engine/stats.ts';
import type { Direction, Phase } from '../engine/types.ts';
import { recordOf } from './records.ts';

/** The closer a pattern is to a decision, the more its timeframe is worth showing. */
const PHASE_POINTS: Record<Phase | 'none', number> = { confirmed: 5, confirming: 4, waiting: 3, forming: 2, trend: 1, none: 0 };
/** A proven record outranks any phase. A proven bad one sinks it. */
const GRADE_POINTS: Record<Grade, number> = { better: 10, same: 0, few: -0.3, worse: -2.5 };
const EDGE_POINTS = 10;
/** With this many past cases, an edge counts for half. With fewer, for less. */
const HALF_TRUST_CASES = 200;
/** A timeframe without a clear direction stays below any that has one. */
const UNCLEAR_MAX_POINTS = 1.5;
const UNCLEAR_FACTOR = 0.6;
const OPPOSED_PENALTY = 1;

export interface TimeframeReading {
  timeframe: Timeframe;
  reading: Reading;
}

export interface TimeframePick {
  timeframe: Timeframe;
  /** Whether Auto and the alerts look at this timeframe. */
  isAutoCandidate: boolean;
  direction: Direction;
  phase: Phase | 'none';
  hasConflict: boolean;
  /** The prices of an entry that is open right now. */
  entry: { target: number; stop: number } | null;
  patternName: string | null;
  grade: Grade | null;
  /** The next larger timeframe, when it points the other way. */
  opposedBy: Timeframe | null;
  score: number;
}

/** Ranks timeframes, best first, with those that are not for Auto at the end. Expects them from small to large. */
export function pickTimeframe(readings: TimeframeReading[]): TimeframePick[] {
  const picks = readings.map(({ timeframe, reading }, position): TimeframePick => {
    const { direction, phase, hasConflict, lead } = reading;
    const patternName = lead?.tracked.setup.name ?? null;
    const record = lead && recordOf(timeframe, lead.tracked.setup.name, lead.direction, lead.phase);
    const opposedBy = findOpposition(direction, readings[position + 1]);
    const score = scoreReading(reading, record, opposedBy !== null);
    const isAutoCandidate = AUTO_TIMEFRAMES.includes(timeframe);
    const entry = openEntryOf(reading);
    return { timeframe, isAutoCandidate, direction, phase, hasConflict, entry, patternName, grade: record?.grade ?? null, opposedBy, score };
  });
  return picks.sort((first, second) => Number(second.isAutoCandidate) - Number(first.isAutoCandidate) || second.score - first.score);
}

function openEntryOf({ hasConflict, lead }: Reading): TimeframePick['entry'] {
  if (hasConflict || lead?.phase !== 'confirmed') return null;
  const { target, stop } = lead.tracked.progress;
  return { target: target!, stop };
}

function findOpposition(direction: Direction, larger: TimeframeReading | undefined): Timeframe | null {
  if (!larger || direction === 0) return null;
  return larger.reading.direction === -direction ? larger.timeframe : null;
}

function scoreReading({ direction, phase }: Reading, record: PatternRecord | null, isOpposed: boolean): number {
  let score = PHASE_POINTS[phase];
  if (direction === 0) score = Math.min(score, UNCLEAR_MAX_POINTS) * UNCLEAR_FACTOR;
  if (record) score += GRADE_POINTS[record.grade] + (EDGE_POINTS * record.edge * record.cases) / (record.cases + HALF_TRUST_CASES);
  if (isOpposed) score -= OPPOSED_PENALTY;
  return score;
}
