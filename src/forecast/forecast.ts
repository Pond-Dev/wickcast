import { CANDLE_SECONDS, TIMEFRAMES, WEEK, type CandleSize, type Timeframe } from '../data/timeframes.ts';
import { isTrading, nextOpen } from '../data/trading-hours.ts';
import type { Series } from '../data/yahoo.ts';
import { trackPatterns } from '../engine/follow.ts';
import { averageTrueRange } from '../engine/indicators.ts';
import { readChart, readWithOpenCandle, type Reading } from '../engine/reading.ts';
import { HORIZON_CANDLES } from '../engine/samples.ts';
import type { Candle, Chart } from '../engine/types.ts';
import { describePattern } from './pattern-view.ts';
import { pickTimeframe } from './pick-timeframe.ts';
import { testOf } from './records.ts';

/** Patterns are read from this much history. The page shows the latest part of it. */
const ANALYSED_CANDLES = 1500;
const SHOWN_CANDLES = 260;
/** Empty room on the right of the chart, for the range of outcomes. */
const FUTURE_CANDLES = 16;
const CANDLES_FOR_TYPICAL_SPACING = 200;

export type PriceLoader = (candleSize: CandleSize) => Promise<Series>;

export interface Analysis {
  timeframe: Timeframe;
  series: Series;
  chart: Chart;
  reading: Reading;
}

/** Prices are reused for a while, and the same prices always read the same. */
const finishedAnalyses = new WeakMap<Series, Analysis>();

/** The full answer for one market. Prices and time are handed in, so tests can run offline at any moment. */
export async function forecast(wanted: Timeframe | 'auto', loadPrices: PriceLoader, now: number) {
  const [analyses, previousClose] = await Promise.all([analyseAllTimeframes(loadPrices), loadPreviousDailyClose(loadPrices)]);
  const picks = pickTimeframe(analyses);
  const timeframe = wanted === 'auto' ? picks[0].timeframe : wanted;
  const chosen = analyses.find((analysis) => analysis.timeframe === timeframe) ?? analyse(timeframe, await loadPrices(timeframe));

  const { series, chart, reading } = chosen;
  const firstShownIndex = Math.max(0, chart.candles.length - SHOWN_CANDLES);
  const candles = series.liveCandle ? [...chart.candles, series.liveCandle] : chart.candles;
  return {
    timeframe,
    picks,
    price: series.price,
    previousClose,
    priceTime: series.priceTime,
    market: describeMarket(series, now),
    horizon: { candles: HORIZON_CANDLES, seconds: typicalHorizonSeconds(chart.candles) },
    candles: candles.slice(firstShownIndex),
    futureTimes: futureTimes(series),
    reading: { direction: reading.direction, phase: reading.phase, hasConflict: reading.hasConflict },
    patterns: reading.active.map((active) => describePattern(chosen, active, firstShownIndex)),
    leadIndex: reading.lead ? reading.active.indexOf(reading.lead) : null,
    tested: testOf(timeframe, series.symbol),
  };
}

/** One timeframe that fails to load does not stop the others. */
async function analyseAllTimeframes(loadPrices: PriceLoader): Promise<Analysis[]> {
  const downloads = await Promise.allSettled(TIMEFRAMES.map(loadPrices));
  const analyses = TIMEFRAMES.flatMap((timeframe, position) => {
    const download = downloads[position];
    return download.status === 'fulfilled' ? [analyse(timeframe, download.value)] : [];
  });
  if (analyses.length === 0) throw (downloads[0] as PromiseRejectedResult).reason;
  return analyses;
}

function analyse(timeframe: Timeframe, series: Series): Analysis {
  const finished = finishedAnalyses.get(series);
  if (finished) return finished;

  const candles = series.candles.slice(-ANALYSED_CANDLES);
  const chart: Chart = { candles, atr: averageTrueRange(candles) };
  const closedReading = readChart(chart, trackPatterns(chart), candles.length - 1);
  const reading = series.liveCandle ? readWithOpenCandle(closedReading, series.liveCandle) : closedReading;
  const analysis = { timeframe, series, chart, reading };
  finishedAnalyses.set(series, analysis);
  return analysis;
}

/** Yesterday's closing price, to show today's change. Null when the daily prices did not load. */
async function loadPreviousDailyClose(loadPrices: PriceLoader): Promise<number | null> {
  const daily = await loadPrices('1d').catch(() => null);
  if (!daily) return null;
  const isTodayStillOpen = daily.liveCandle !== null;
  const previousDay = daily.candles.at(isTodayStillOpen ? -1 : -2);
  return previousDay?.close ?? null;
}

function describeMarket({ session, timeframe, liveCandleCloses }: Series, now: number) {
  const opensAt = nextOpen(session, now);
  const firstCandleCloses = opensAt === null ? null : opensAt + CANDLE_SECONDS[timeframe];
  return {
    isOpen: isTrading(session, now),
    opensAt,
    /** When the next candle closes, which is when a pattern can change. Null when it cannot be told. */
    candleCloses: liveCandleCloses ?? firstCandleCloses,
  };
}

/** How long the next 10 candles usually take, nights and weekends included. */
function typicalHorizonSeconds(candles: Candle[]): number {
  const recent = candles.slice(-CANDLES_FOR_TYPICAL_SPACING);
  const durations = recent.slice(HORIZON_CANDLES).map((candle, i) => candle.time - recent[i].time);
  durations.sort((first, second) => first - second);
  return durations[Math.floor(durations.length / 2)];
}

/** Opening times of the next candles, made by repeating the market's last week. */
function futureTimes({ candles: closedCandles, liveCandle }: Series): number[] {
  const candles = liveCandle ? [...closedCandles, liveCandle] : closedCandles;
  const lastTime = candles[candles.length - 1].time;
  const lastWeek = candles.map((candle) => candle.time).filter((time) => time > lastTime - WEEK);
  const times: number[] = [];
  for (let week = 1; times.length < FUTURE_CANDLES; week++) {
    times.push(...lastWeek.map((time) => time + week * WEEK));
  }
  return times.slice(0, FUTURE_CANDLES);
}
