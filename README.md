# Wickcast

Finds 11 classic chart patterns on forex, gold, stocks and crypto, says which way price may go next, and shows how often that call was right in the past.

It runs on your own computer, for one person. It never places orders.

> **Status: in progress.** The pattern engine, price data and back-test are done. The server and web page come next.

## What testing says so far

On 64 markets and about 950,000 candles (1 hour to 1 week), **no pattern has clearly beaten guessing**. Most calls land within a few points of what guessing scores. Trading costs are not included and would make results worse.

Treat a call as an idea to check, not a signal to follow. This is not financial advice.

## How a call is made

1. Find swing highs and lows, then match them against the 11 patterns.
2. Wait for a candle to close past the pattern's line.
3. Wait for two more candles to hold past it.
4. Set the target from the pattern's height and the stop at the last swing.
5. Compare with the record of the same pattern on the same timeframe.

Every step uses only candles that had closed at that moment. A test replays random charts and fails if a later candle ever changes an earlier answer.

The pattern rules follow [11 chart patterns you should know](https://www.forex.com/en/learn-trading/11-chart-patterns-you-should-know/). The exact thresholds are this project's own.

## Commands

Needs Node 24 or newer.

```bash
npm install
npm test             # engine and statistics tests
npm run typecheck
npm run calibrate    # re-measure every pattern, writes data/stats.json
```

## Layout

How the parts fit together is in [docs/architecture.md](docs/architecture.md).

| Path | What it holds |
|---|---|
| `src/engine/detect.ts` | The rules for each pattern |
| `src/engine/track.ts` | What happens after a pattern appears: breakout, confirmation, stop, target |
| `src/engine/stats.ts` | Hit rates compared with guessing |
| `src/data/yahoo.ts` | Prices from Yahoo Finance (unofficial, personal use) |
| `scripts/calibrate.ts` | The back-test |
