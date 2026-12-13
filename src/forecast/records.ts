import { readFileSync } from 'node:fs';
import type { Timeframe } from '../data/timeframes.ts';
import { sampleKey, type Stage } from '../engine/samples.ts';
import type { PatternRecord } from '../engine/stats.ts';
import type { Direction, Phase } from '../engine/types.ts';

/** Written by scripts/calibrate.ts. */
export interface StoredRecords {
  rules: string;
  timeframes: Partial<Record<Timeframe, TimeframeRecords>>;
}

export interface TimeframeRecords {
  marketCount: number;
  /** One record for every pattern, direction and stage, over all tested markets. */
  patterns: Record<string, PatternRecord>;
  /** Every confirmed pattern on a single market that the page shows. */
  markets: Record<string, PatternRecord>;
}

/** The stage whose past calls resemble a pattern in this phase. */
const STAGE_OF_PHASE: Record<Phase, Stage> = {
  forming: 'forming',
  waiting: 'forming',
  trend: 'forming',
  confirming: 'breakout',
  confirmed: 'confirmed',
  late: 'confirmed',
};

const storedRecords: StoredRecords = JSON.parse(readFileSync(new URL('../../data/stats.json', import.meta.url), 'utf8'));

/** How this kind of call did in the past, or null when it was never tested. */
export function recordOf(timeframe: Timeframe, name: string, direction: Direction, phase: Phase): PatternRecord | null {
  if (direction === 0) return null;
  return storedRecords.timeframes[timeframe]?.patterns[sampleKey(name, direction, STAGE_OF_PHASE[phase])] ?? null;
}

/** What the back-test found on one timeframe. */
export interface TestSummary {
  marketCount: number;
  /** How many patterns clearly beat guessing. */
  betterCount: number;
  /** Every confirmed pattern on this market alone. */
  thisMarket: PatternRecord | null;
}

export function testOf(timeframe: Timeframe, symbol: string): TestSummary | null {
  const tested = storedRecords.timeframes[timeframe];
  if (!tested) return null;
  const betterPatterns = Object.values(tested.patterns).filter((record) => record.grade === 'better');
  return { marketCount: tested.marketCount, betterCount: betterPatterns.length, thisMarket: tested.markets[symbol] ?? null };
}

/** For a pattern that can break either way: the share of past breakouts that went up and down. */
export function breakoutShares(timeframe: Timeframe, name: string): { up: number; down: number } | null {
  const patterns = storedRecords.timeframes[timeframe]?.patterns;
  const up = patterns?.[sampleKey(name, 1, 'breakout')]?.cases ?? 0;
  const down = patterns?.[sampleKey(name, -1, 'breakout')]?.cases ?? 0;
  const total = up + down;
  return total > 0 ? { up: up / total, down: down / total } : null;
}
