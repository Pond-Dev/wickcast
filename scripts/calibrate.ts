/**
 * Measures how often each pattern was right, on many markets, and writes data/stats.json.
 * Run `npm run calibrate` again after changing any rule in src/engine. Add --fresh to download prices again.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { atr } from '../src/engine/indicators.ts';
import { track } from '../src/engine/track.ts';
import { answerSamples, samplesOf, summarize, type PatternRecord, type Sample } from '../src/engine/stats.ts';
import { AUTO_TIMEFRAMES, FULL_RANGE, fetchSeries, type Timeframe } from '../src/data/yahoo.ts';

const UNIVERSE = {
  forex: ['EURUSD=X', 'GBPUSD=X', 'JPY=X', 'CHF=X', 'AUDUSD=X', 'NZDUSD=X', 'CAD=X', 'EURJPY=X', 'GBPJPY=X', 'EURGBP=X', 'AUDJPY=X', 'THB=X'],
  commodities: ['GC=F', 'SI=F', 'CL=F', 'NG=F', 'HG=F'],
  indices: ['^GSPC', '^NDX', '^DJI', '^GDAXI', '^FTSE', '^N225', '^HSI', '^SET.BK'],
  crypto: ['BTC-USD', 'ETH-USD', 'SOL-USD', 'XRP-USD', 'BNB-USD', 'ADA-USD', 'DOGE-USD'],
  us: ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'TSLA', 'GOOGL', 'META', 'AMD', 'JPM', 'XOM', 'KO', 'DIS', 'INTC', 'BA', 'WMT', 'NFLX'],
  thai: ['PTT.BK', 'AOT.BK', 'CPALL.BK', 'KBANK.BK', 'SCB.BK', 'ADVANC.BK', 'GULF.BK', 'BDMS.BK', 'PTTEP.BK', 'SCC.BK', 'DELTA.BK', 'CPN.BK', 'MINT.BK', 'TRUE.BK', 'BBL.BK', 'KTB.BK'],
};
const CLUSTER_DAYS: Record<string, number> = { '1h': 7, '4h': 14, '1d': 30, '1wk': 91 };
const fresh = process.argv.includes('--fresh');

async function history(symbol: string, tf: Timeframe) {
  const file = `.cache/${symbol.replace(/[^A-Za-z0-9.-]/g, '_')}_${tf}.json`;
  if (!fresh) {
    try {
      return JSON.parse(await readFile(file, 'utf8')).candles;
    } catch {}
  }
  const series = await fetchSeries(symbol, tf, FULL_RANGE[tf]);
  await writeFile(file, JSON.stringify({ candles: series.candles }));
  await new Promise((r) => setTimeout(r, 250));
  return series.candles;
}

await mkdir('.cache', { recursive: true });
await mkdir('data', { recursive: true });

const timeframes: Record<string, { patterns: Record<string, PatternRecord>; answers: Record<string, PatternRecord>; markets: Record<string, PatternRecord>; symbols: number; candles: number }> = {};
for (const tf of AUTO_TIMEFRAMES) {
  const pool = new Map<string, Sample[]>();
  const answers: Sample[] = [];
  const recent = new Set<Sample>();
  const byMarket = new Map<string, Sample[]>();
  let symbols = 0;
  let candles = 0;
  for (const [market, list] of Object.entries(UNIVERSE)) {
    for (const symbol of list) {
      let c;
      try {
        c = await history(symbol, tf);
      } catch (e) {
        console.warn(`skip ${symbol} ${tf}: ${(e as Error).message}`);
        continue;
      }
      const a = atr(c);
      const all = track(c, a);
      const cutoff = c[Math.floor(c.length * 0.7)].t;
      for (const s of samplesOf(c, a, all)) {
        if (s.t >= cutoff) recent.add(s);
        if (!pool.has(s.key)) pool.set(s.key, []);
        pool.get(s.key)!.push(s);
        if (s.key.endsWith('confirmed')) {
          if (!byMarket.has(market)) byMarket.set(market, []);
          byMarket.get(market)!.push(s);
        }
      }
      for (const s of answerSamples(c, a, all)) {
        if (s.t >= cutoff) recent.add(s);
        answers.push(s);
      }
      symbols++;
      candles += c.length;
    }
  }
  const sum = (s: Sample[]) => summarize(s, (x) => recent.has(x), CLUSTER_DAYS[tf] * 86400);
  const group = (m: Iterable<[string, Sample[]]>) => Object.fromEntries([...m].sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, s]) => [k, sum(s)]));
  const phases = new Map<string, Sample[]>([['all', answers]]);
  for (const s of answers) {
    if (!phases.has(s.key)) phases.set(s.key, []);
    phases.get(s.key)!.push(s);
  }
  timeframes[tf] = { patterns: group(pool), answers: group(phases), markets: group(byMarket), symbols, candles };
  console.log(`${tf}: ${symbols} markets, ${candles} candles, ${[...pool.values()].reduce((n, s) => n + s.length, 0)} samples`);
}
await writeFile('data/stats.json', JSON.stringify({ made: new Date().toISOString().slice(0, 10), timeframes }));

const pct = (x: number) => (x * 100).toFixed(1).padStart(5);
for (const [tf, t] of Object.entries(timeframes)) {
  console.log(`\n== ${tf} ==  (hit% vs guess%, edge in points, z; early z / recent z; trades meanR)`);
  for (const [title, set] of [['answers', t.answers], ['markets, confirmed', t.markets], ['patterns', t.patterns]] as const) {
    console.log(`-- ${title}`);
    for (const [k, r] of Object.entries(set)) {
      if (title === 'patterns' && !k.endsWith('confirmed') && !k.includes('staircase')) continue;
      console.log(
        `${k.padEnd(40)} n=${String(r.n).padStart(6)} ${pct(r.hit)} vs ${pct(r.base)}  ${(r.edge * 100).toFixed(1).padStart(5)}  z=${r.z.toFixed(1).padStart(5)}  ${r.early.z.toFixed(1)}/${r.recent.z.toFixed(1)}  ${r.trades ? `R=${r.trades.meanR} (n=${r.trades.n})` : ''}  ${r.grade}`,
      );
    }
  }
}
