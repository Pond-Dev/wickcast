/**
 * Measures how often each pattern was right, on many markets, and writes data/stats.json.
 * Run `npm run calibrate` after changing any rule in src/engine. Add --fresh to download prices again.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { DAY, TIMEFRAMES, type Timeframe } from '../src/data/timeframes.ts';
import { FULL_RANGE, fetchSeries } from '../src/data/yahoo.ts';
import { trackPatterns } from '../src/engine/follow.ts';
import { averageTrueRange } from '../src/engine/indicators.ts';
import { rulesFingerprint } from '../src/engine/rules.ts';
import { answerSamples, patternSamples, type Sample } from '../src/engine/samples.ts';
import { summarize, type PatternRecord } from '../src/engine/stats.ts';
import type { Candle, Chart } from '../src/engine/types.ts';
import type { StoredRecords } from '../src/forecast/records.ts';

const MARKETS = {
  forex: ['EURUSD=X', 'GBPUSD=X', 'JPY=X', 'CHF=X', 'AUDUSD=X', 'NZDUSD=X', 'CAD=X', 'EURJPY=X', 'GBPJPY=X', 'EURGBP=X', 'AUDJPY=X', 'THB=X'],
  commodities: ['GC=F', 'SI=F', 'CL=F', 'NG=F', 'HG=F'],
  indices: ['^GSPC', '^NDX', '^DJI', '^GDAXI', '^FTSE', '^N225', '^HSI', '^SET.BK'],
  crypto: ['BTC-USD', 'ETH-USD', 'SOL-USD', 'XRP-USD', 'BNB-USD', 'ADA-USD', 'DOGE-USD'],
  usStocks: ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'TSLA', 'GOOGL', 'META', 'AMD', 'JPM', 'XOM', 'KO', 'DIS', 'INTC', 'BA', 'WMT', 'NFLX'],
  thaiStocks: [
    'PTT.BK', 'AOT.BK', 'CPALL.BK', 'KBANK.BK', 'SCB.BK', 'ADVANC.BK', 'GULF.BK', 'BDMS.BK',
    'PTTEP.BK', 'SCC.BK', 'DELTA.BK', 'CPN.BK', 'MINT.BK', 'TRUE.BK', 'BBL.BK', 'KTB.BK',
  ],
};
/** The markets on the page. Each also gets a record of its own. */
const SHOWN_SYMBOLS = ['GC=F', 'BTC-USD'];

/** A rule must work on the older part and again on the newer part. */
const OLDER_PART = 0.7;
/** Calls inside one period count as one, because markets move together. Longer candles need longer periods. */
const PERIOD_DAYS: Record<Timeframe, number> = { '5m': 1, '15m': 2, '1h': 7, '4h': 14, '1d': 30, '1wk': 91 };

const CACHE_FOLDER = '.cache';
const STATS_FILE = 'data/stats.json';
const PAUSE_BETWEEN_DOWNLOADS_MS = 250;
const downloadAgain = process.argv.includes('--fresh');

/** All samples of one timeframe, sorted into the groups that get a record. */
interface Collection {
  marketCount: number;
  candleCount: number;
  historyDays: number;
  recent: Set<Sample>;
  byPattern: Map<string, Sample[]>;
  confirmedBySymbol: Map<string, Sample[]>;
  confirmedByMarketType: Map<string, Sample[]>;
  answersByPhase: Map<string, Sample[]>;
}

await mkdir(CACHE_FOLDER, { recursive: true });
const timeframes: Partial<StoredRecords['timeframes']> = {};
const reports: string[] = [];
for (const timeframe of TIMEFRAMES) {
  const collection = await collectSamples(timeframe);
  const recordsOf = (groups: Map<string, Sample[]>) => summarizeGroups(groups, collection.recent, PERIOD_DAYS[timeframe] * DAY);
  const patterns = recordsOf(collection.byPattern);
  const markets = recordsOf(collection.confirmedBySymbol);
  const { marketCount, candleCount, historyDays } = collection;
  timeframes[timeframe] = { marketCount, historyDays, patterns, markets };
  reports.push(
    `\n== ${timeframe}: ${marketCount} markets, ${candleCount} candles, ${historyDays} days ==`,
    reportTable('Answers of the app', recordsOf(collection.answersByPhase)),
    reportTable('Markets on the page, confirmed patterns', markets),
    reportTable('Market types, confirmed patterns', recordsOf(collection.confirmedByMarketType)),
    reportTable('Confirmed patterns', onlyConfirmed(patterns)),
  );
}
await writeFile(STATS_FILE, JSON.stringify({ rules: rulesFingerprint(), timeframes }));
console.log(reports.join('\n'));

async function collectSamples(timeframe: Timeframe): Promise<Collection> {
  const collection: Collection = {
    marketCount: 0,
    candleCount: 0,
    historyDays: 0,
    recent: new Set(),
    byPattern: new Map(),
    confirmedBySymbol: new Map(),
    confirmedByMarketType: new Map(),
    answersByPhase: new Map(),
  };
  for (const [marketType, symbols] of Object.entries(MARKETS)) {
    // Yahoo's daily forex "close" is the price at the start of the day, so those candles cannot be trusted.
    if (marketType === 'forex' && timeframe === '1d') continue;
    for (const symbol of symbols) {
      const candles = await loadHistory(symbol, timeframe);
      if (candles) addMarket(collection, marketType, symbol, candles);
    }
  }
  return collection;
}

function addMarket(collection: Collection, marketType: string, symbol: string, candles: Candle[]): void {
  const chart: Chart = { candles, atr: averageTrueRange(candles) };
  const patterns = trackPatterns(chart);
  const fromPatterns = patternSamples(chart, patterns);
  const fromAnswers = answerSamples(chart, patterns);
  collection.marketCount++;
  collection.candleCount += candles.length;
  collection.historyDays = Math.max(collection.historyDays, daysBetween(candles[0], candles[candles.length - 1]));

  const recentFrom = candles[Math.floor(candles.length * OLDER_PART)].time;
  for (const sample of [...fromPatterns, ...fromAnswers]) {
    if (sample.time >= recentFrom) collection.recent.add(sample);
  }
  for (const sample of fromPatterns) {
    addToGroup(collection.byPattern, sample.key, sample);
    if (!sample.key.endsWith('confirmed')) continue;
    addToGroup(collection.confirmedByMarketType, marketType, sample);
    if (SHOWN_SYMBOLS.includes(symbol)) addToGroup(collection.confirmedBySymbol, symbol, sample);
  }
  for (const sample of fromAnswers) {
    addToGroup(collection.answersByPhase, 'all', sample);
    addToGroup(collection.answersByPhase, sample.key, sample);
  }
}

function daysBetween(first: Candle, last: Candle): number {
  return Math.round((last.time - first.time) / DAY);
}

function addToGroup(groups: Map<string, Sample[]>, key: string, sample: Sample): void {
  const group = groups.get(key);
  if (group) group.push(sample);
  else groups.set(key, [sample]);
}

/** Prices from an earlier run when there are any. Null when Yahoo cannot deliver this market. */
async function loadHistory(symbol: string, timeframe: Timeframe): Promise<Candle[] | null> {
  const file = `${CACHE_FOLDER}/${symbol.replace(/[^A-Za-z0-9.-]/g, '_')}_${timeframe}.json`;
  if (!downloadAgain) {
    const cached = await readFile(file, 'utf8').catch(() => null);
    if (cached) return JSON.parse(cached);
  }
  try {
    const { candles } = await fetchSeries(symbol, timeframe, FULL_RANGE[timeframe]);
    await writeFile(file, JSON.stringify(candles));
    await new Promise((resolve) => setTimeout(resolve, PAUSE_BETWEEN_DOWNLOADS_MS));
    return candles;
  } catch (error) {
    console.warn(`Skipped ${symbol} on ${timeframe}: ${(error as Error).message}`);
    return null;
  }
}

function summarizeGroups(groups: Map<string, Sample[]>, recent: Set<Sample>, periodSeconds: number): Record<string, PatternRecord> {
  const keys = [...groups.keys()].sort();
  return Object.fromEntries(keys.map((key) => [key, summarize(groups.get(key)!, (sample) => recent.has(sample), periodSeconds)]));
}

function onlyConfirmed(records: Record<string, PatternRecord>): Record<string, PatternRecord> {
  return Object.fromEntries(Object.entries(records).filter(([key]) => key.endsWith('confirmed')));
}

function reportTable(title: string, records: Record<string, PatternRecord>): string {
  const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`.padStart(6);
  const rows = Object.entries(records).map(([key, record]) => {
    const zScores = [record, record.early, record.recent].map((score) => score.zScore.toFixed(1).padStart(5)).join(' ');
    const trades = record.trades ? `${record.trades.averageResult.toFixed(3).padStart(7)} x risk` : '';
    const cases = String(record.cases).padStart(6);
    const rates = `${percent(record.hitRate)} ${percent(record.guessRate)}`;
    return `${key.padEnd(40)} ${cases} ${rates} ${zScores}  ${record.grade.padEnd(6)} ${trades}`;
  });
  const header = `${title.padEnd(40)}  cases    hit  guess     z early  late  grade  average trade`;
  return [header, ...rows, ''].join('\n');
}
