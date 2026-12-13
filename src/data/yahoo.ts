import type { Candle } from '../engine/types.ts';

export const TIMEFRAMES = ['15m', '1h', '4h', '1d', '1wk'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
/** 15m is left out of Auto: 60 days of history is too short to measure how often a pattern works. */
export const AUTO_TIMEFRAMES: Timeframe[] = ['1h', '4h', '1d', '1wk'];

const SECONDS: Record<Timeframe, number> = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '1wk': 604800 };
const LIVE_RANGE: Record<Timeframe, string> = { '15m': '1mo', '1h': '1y', '4h': '730d', '1d': '5y', '1wk': '10y' };
export const FULL_RANGE: Record<Timeframe, string> = { '15m': '60d', '1h': '730d', '4h': '730d', '1d': '10y', '1wk': '10y' };
const FRESH_MS: Record<Timeframe, number> = { '15m': 45e3, '1h': 90e3, '4h': 180e3, '1d': 300e3, '1wk': 1800e3 };

const DAY = 86400;
const HOST = 'https://query1.finance.yahoo.com';
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', Accept: 'application/json' };

export interface Session {
  kind: 'stock' | 'forex' | 'futures' | 'crypto';
  timezone: string;
  /** Latest regular session Yahoo reports, unix seconds. */
  start: number;
  end: number;
}

export interface Series {
  symbol: string;
  timeframe: Timeframe;
  name: string;
  currency: string;
  decimals: number;
  price: number;
  priceTime: number;
  /** Closed candles only. Patterns are read from these. */
  candles: Candle[];
  /** The candle still being formed, and when it closes. */
  live: Candle | null;
  liveEnds: number | null;
  session: Session;
}

export class DataError extends Error {}

interface RawChart {
  meta: Record<string, any>;
  timestamp?: number[];
  indicators: { quote: Record<'open' | 'high' | 'low' | 'close' | 'volume', (number | null)[]>[] };
}

const kindOf = (type: string): Session['kind'] =>
  type === 'CRYPTOCURRENCY' ? 'crypto' : type === 'CURRENCY' ? 'forex' : type === 'FUTURE' ? 'futures' : 'stock';

function local(t: number, timezone: string): { day: number; minute: number; date: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(t * 1000).map((p) => [p.type, p.value]),
  );
  return {
    day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

/** Whether the market trades at `t`. Exchange holidays are only known for the current day. */
export function isTrading(s: Session, t: number, now = t): boolean {
  if (s.kind === 'crypto') return true;
  if (s.kind === 'stock') {
    const here = local(t, s.timezone);
    const open = local(s.start, s.timezone);
    if (here.day === 0 || here.day === 6) return false;
    if (here.date === local(now, s.timezone).date && here.date !== open.date) return false;
    return here.minute >= open.minute && here.minute < open.minute + (s.end - s.start) / 60;
  }
  const ny = local(t, 'America/New_York');
  const opens = s.kind === 'forex' ? 17 * 60 : 18 * 60;
  if (ny.day === 6) return false;
  if (ny.day === 0) return ny.minute >= opens;
  if (ny.day === 5) return ny.minute < 17 * 60;
  return s.kind === 'forex' || ny.minute < 17 * 60 || ny.minute >= opens;
}

/** Next opening time, or null while the market is open. */
export function nextOpen(s: Session, now: number): number | null {
  if (isTrading(s, now)) return null;
  for (let t = Math.ceil(now / 900) * 900; t < now + 5 * DAY; t += 900) if (isTrading(s, t, now)) return t;
  return null;
}

function candleEnd(t: number, tf: Timeframe, s: Session): number {
  const inSession = t >= s.start && t < s.end;
  if (tf === '1wk') return t + (s.kind === 'crypto' ? 7 : 5) * DAY;
  if (tf === '1d') return inSession ? s.end : t + (s.kind === 'stock' ? s.end - s.start : DAY);
  const end = t + SECONDS[tf];
  return s.kind === 'stock' && inSession ? Math.min(end, s.end) : end;
}

export function parseChart(raw: RawChart, symbol: string, timeframe: Timeframe, now: number): Series {
  const { meta } = raw;
  const q = raw.indicators.quote[0];
  const all: Candle[] = [];
  for (let i = 0; i < (raw.timestamp?.length ?? 0); i++) {
    const [o, h, l, c] = [q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i]];
    if (o == null || h == null || l == null || c == null || !(l > 0)) continue;
    all.push({ t: raw.timestamp![i], o, h: Math.max(o, h, l, c), l: Math.min(o, h, l, c), c, v: q.volume?.[i] ?? 0 });
  }
  if (all.length < 60) throw new DataError(`Not enough price history for ${symbol} on ${timeframe}.`);

  // Yahoo appends the latest quote as an extra bar stamped with its own time. Fold it into the bar it belongs to.
  // The two-hour slack keeps a clock change from looking like a short day or week.
  const [prev, tail] = all.slice(-2);
  const slack = SECONDS[timeframe] >= DAY ? 7200 : 0;
  if (tail.t - prev.t < SECONDS[timeframe] - slack) {
    all.pop();
    all[all.length - 1] = { ...prev, h: Math.max(prev.h, tail.h), l: Math.min(prev.l, tail.l), c: tail.c, v: Math.max(prev.v, tail.v) };
  }

  const regular = meta.currentTradingPeriod?.regular ?? { start: now, end: now };
  const session: Session = { kind: kindOf(meta.instrumentType), timezone: meta.exchangeTimezoneName ?? 'UTC', start: regular.start, end: regular.end };
  const last = all[all.length - 1];
  const ends = candleEnd(last.t, timeframe, session);
  const forming = ends > now;
  return {
    symbol,
    timeframe,
    name: meta.longName || meta.shortName || symbol,
    currency: meta.currency ?? '',
    decimals: meta.priceHint ?? 2,
    price: meta.regularMarketPrice ?? last.c,
    priceTime: meta.regularMarketTime ?? last.t,
    candles: forming ? all.slice(0, -1) : all,
    live: forming ? last : null,
    liveEnds: forming ? ends : null,
    session,
  };
}

async function get(path: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(HOST + path, { headers: HEADERS, signal: AbortSignal.timeout(15e3) });
    } catch {
      if (attempt < 2) continue;
      throw new DataError('Could not reach Yahoo Finance. Check the internet connection.');
    }
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    if (res.status === 404) throw new DataError('Yahoo Finance has no data for this symbol.');
    throw new DataError(`Yahoo Finance answered with status ${res.status}. Try again in a minute.`);
  }
}

export async function fetchSeries(symbol: string, timeframe: Timeframe, range = LIVE_RANGE[timeframe]): Promise<Series> {
  const body = await get(`/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${timeframe}&range=${range}`);
  const raw = body?.chart?.result?.[0];
  if (!raw) throw new DataError('Yahoo Finance has no data for this symbol.');
  return parseChart(raw, symbol, timeframe, Date.now() / 1000);
}

const cache = new Map<string, { at: number; series: Promise<Series> }>();

/** Same as fetchSeries, but reuses a recent answer and never asks twice at once. */
export function loadSeries(symbol: string, timeframe: Timeframe): Promise<Series> {
  const key = `${symbol} ${timeframe}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS[timeframe]) return hit.series;
  const series = fetchSeries(symbol, timeframe);
  cache.set(key, { at: Date.now(), series });
  series.catch(() => cache.delete(key));
  return series;
}

export interface Found {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
}

export async function search(q: string): Promise<Found[]> {
  const body = await get(`/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0`);
  return (body.quotes ?? [])
    .filter((x: any) => x.symbol && ['EQUITY', 'ETF', 'INDEX', 'CURRENCY', 'CRYPTOCURRENCY', 'FUTURE'].includes(x.quoteType))
    .slice(0, 8)
    .map((x: any) => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: x.exchDisp ?? '', type: x.typeDisp ?? x.quoteType }));
}
