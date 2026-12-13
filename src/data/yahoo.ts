import type { Candle } from '../engine/types.ts';
import { CANDLE_SECONDS, DAY, HOUR, type Timeframe } from './timeframes.ts';
import type { Session } from './trading-hours.ts';

const CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart/';
/** Yahoo refuses requests that do not look like a browser. */
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', Accept: 'application/json' };
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1500;

/** Enough history for the page. */
const LIVE_RANGE: Record<Timeframe, string> = { '5m': '10d', '15m': '1mo', '1h': '1y', '4h': '730d', '1d': '5y', '1wk': '10y' };
/** The most history Yahoo gives, for the back-test. */
export const FULL_RANGE: Record<Timeframe, string> = { '5m': '60d', '15m': '60d', '1h': '730d', '4h': '730d', '1d': '10y', '1wk': '10y' };
/** How long downloaded prices are reused before asking again. */
const REUSE_MS: Record<Timeframe, number> = { '5m': 45_000, '15m': 45_000, '1h': 90_000, '4h': 180_000, '1d': 300_000, '1wk': 1_800_000 };

const MIN_CANDLES = 60;

export interface Series {
  symbol: string;
  timeframe: Timeframe;
  price: number;
  priceTime: number;
  /** Closed candles only. Patterns are read from these. */
  candles: Candle[];
  /** The candle still being formed, and when it closes. */
  liveCandle: Candle | null;
  liveCandleCloses: number | null;
  session: Session;
}

/** A price problem the user can understand. The message is shown on the page, so it is in Thai. */
export class DataError extends Error {}

interface YahooChart {
  meta: {
    instrumentType?: string;
    exchangeTimezoneName?: string;
    regularMarketPrice?: number;
    regularMarketTime?: number;
    currentTradingPeriod?: { regular: { start: number; end: number } };
  };
  timestamp?: number[];
  indicators: { quote: Record<'open' | 'high' | 'low' | 'close' | 'volume', (number | null)[]>[] };
}

const downloads = new Map<string, { startedAt: number; series: Promise<Series> }>();

/** Same as fetchSeries, but reuses a recent download. If Yahoo fails, the last good prices are used again. */
export function loadSeries(symbol: string, timeframe: Timeframe): Promise<Series> {
  const key = `${symbol} ${timeframe}`;
  const previous = downloads.get(key);
  if (previous && Date.now() - previous.startedAt < REUSE_MS[timeframe]) return previous.series;

  const series = fetchSeries(symbol, timeframe, LIVE_RANGE[timeframe]).catch((error) => {
    if (previous) return previous.series;
    downloads.delete(key);
    throw error;
  });
  downloads.set(key, { startedAt: Date.now(), series });
  return series;
}

export async function fetchSeries(symbol: string, timeframe: Timeframe, range: string): Promise<Series> {
  const url = `${CHART_URL}${encodeURIComponent(symbol)}?interval=${timeframe}&range=${range}`;
  const body = await fetchJson(url);
  const chart: YahooChart | undefined = body?.chart?.result?.[0];
  if (!chart) throw new DataError('Yahoo Finance ไม่มีข้อมูลของตลาดนี้');
  return parseChart(chart, symbol, timeframe, Date.now() / 1000);
}

async function fetchJson(url: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    const isLastAttempt = attempt === MAX_ATTEMPTS;
    let response: Response;
    try {
      response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      if (isLastAttempt) throw new DataError('ติดต่อ Yahoo Finance ไม่ได้ ลองเช็กอินเทอร์เน็ต');
      continue;
    }
    if (response.ok) return response.json();
    if (response.status === 404) throw new DataError('Yahoo Finance ไม่มีข้อมูลของตลาดนี้');

    const isTemporary = response.status === 429 || response.status >= 500;
    if (!isTemporary || isLastAttempt) {
      throw new DataError(`Yahoo Finance ตอบกลับด้วยรหัส ${response.status} ลองใหม่ในอีก 1 นาที`);
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt));
  }
}

export function parseChart(chart: YahooChart, symbol: string, timeframe: Timeframe, now: number): Series {
  const candles = mergeLatestQuote(readCandles(chart), timeframe);
  if (candles.length < MIN_CANDLES) throw new DataError(`ราคาย้อนหลังของ ${symbol} (${timeframe}) มีไม่พอ`);

  const session = readSession(chart, now);
  const last = candles[candles.length - 1];
  const lastCloses = candleCloseTime(last.time, timeframe, session);
  const isLastOpen = lastCloses > now;
  return {
    symbol,
    timeframe,
    price: chart.meta.regularMarketPrice ?? last.close,
    priceTime: chart.meta.regularMarketTime ?? last.time,
    candles: isLastOpen ? candles.slice(0, -1) : candles,
    liveCandle: isLastOpen ? last : null,
    liveCandleCloses: isLastOpen ? lastCloses : null,
    session,
  };
}

function readCandles({ timestamp = [], indicators }: YahooChart): Candle[] {
  const quote = indicators.quote[0];
  const candles: Candle[] = [];
  timestamp.forEach((time, i) => {
    const open = quote.open?.[i];
    const high = quote.high?.[i];
    const low = quote.low?.[i];
    const close = quote.close?.[i];
    const hasGap = open == null || high == null || low == null || close == null || low <= 0;
    if (hasGap) return;
    candles.push({
      time,
      open,
      high: Math.max(open, high, low, close),
      low: Math.min(open, high, low, close),
      close,
      volume: quote.volume?.[i] ?? 0,
    });
  });
  return candles;
}

/** Yahoo adds the latest quote as an extra candle stamped with its own time. This folds it into the candle it belongs to. */
function mergeLatestQuote(candles: Candle[], timeframe: Timeframe): Candle[] {
  if (candles.length < 2) return candles;
  const [previous, latest] = candles.slice(-2);
  // A clock change makes one day or week up to an hour short. That is still a real candle.
  const clockChangeSlack = CANDLE_SECONDS[timeframe] >= DAY ? 2 * HOUR : 0;
  const isRealCandle = latest.time - previous.time >= CANDLE_SECONDS[timeframe] - clockChangeSlack;
  if (isRealCandle) return candles;

  const merged: Candle = {
    ...previous,
    high: Math.max(previous.high, latest.high),
    low: Math.min(previous.low, latest.low),
    close: latest.close,
    volume: Math.max(previous.volume, latest.volume),
  };
  return [...candles.slice(0, -2), merged];
}

function readSession({ meta }: YahooChart, now: number): Session {
  const regular = meta.currentTradingPeriod?.regular ?? { start: now, end: now };
  const kinds: Record<string, Session['kind']> = { CRYPTOCURRENCY: 'crypto', CURRENCY: 'forex', FUTURE: 'futures' };
  return {
    kind: kinds[meta.instrumentType ?? ''] ?? 'stock',
    timezone: meta.exchangeTimezoneName ?? 'UTC',
    start: regular.start,
    end: regular.end,
  };
}

function candleCloseTime(openTime: number, timeframe: Timeframe, session: Session): number {
  const isInSession = openTime >= session.start && openTime < session.end;
  const isStock = session.kind === 'stock';
  if (timeframe === '1wk') return openTime + (session.kind === 'crypto' ? 7 : 5) * DAY;
  if (timeframe === '1d') {
    if (isInSession) return session.end;
    return openTime + (isStock ? session.end - session.start : DAY);
  }
  const closeTime = openTime + CANDLE_SECONDS[timeframe];
  return isStock && isInSession ? Math.min(closeTime, session.end) : closeTime;
}
