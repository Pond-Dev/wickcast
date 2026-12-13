# Wickcast architecture

Wickcast answers one question for a market you pick: **which way do its chart patterns point, and how often was that kind of call right before?**

It runs on one computer, for one person, and never places orders.

> **Status: proposed.** The engine, price loading and back-test exist today. [The move](#getting-there) to the layout below has not started.

## The shape

Five modules. Arrows point at what a module is allowed to use, and they never point back.

```mermaid
flowchart TD
  browser["Browser page<br/>draws, never decides"]
  web["web<br/>HTTP on localhost, watchlist file"]
  forecast["forecast<br/>picks the timeframe, builds the answer"]
  market["market<br/>prices, sessions, search"]
  engine["engine<br/>finds and follows the 11 patterns"]
  evidence["evidence<br/>how often each call was right"]
  calibrate["calibrate script<br/>back-test on 64 markets"]
  yahoo[("Yahoo Finance")]
  stats[("data/stats.json")]

  browser --> web --> forecast
  forecast --> market
  forecast --> engine
  forecast --> evidence
  market --> yahoo
  evidence --> stats
  calibrate --> market
  calibrate --> engine
  calibrate --> evidence
```

| Module | The only things a caller needs | What it hides |
|---|---|---|
| `engine` | `read(candles)` | Swings, 11 pattern rules, duplicates, breakouts, stops, targets |
| `market` | `series(symbol, timeframe)`, `search(text)` | Yahoo's quirks, retries, caching, trading hours, which candle is still open |
| `evidence` | `recordOf(timeframe, call)`, `measure(samples)` | Sampling, comparison with guessing, grading, the file format |
| `forecast` | `chart(symbol, timeframe)`, `scan(watchlist)` | Choosing a timeframe, ranking markets, combining the three modules above |
| `web` | Four HTTP routes | Request checks, static files, saving the watchlist |

## Rules that keep it honest

These matter more than the folder names. Each one is guarded by a test.

1. **No peeking.** An answer at candle *n* uses candles up to *n* and nothing later. The test replays random charts and compares.
2. **Closed candles decide.** The candle still forming may be drawn and may show distance to a line. It never changes a pattern's state.
3. **The engine is pure.** Candles in, reading out. No network, files or clock. The back-test and the live page therefore run the same code.
4. **Evidence comes with every call.** A direction is never shown without its record, or a plain statement that there is none.
5. **Evidence matches the rules that made it.** `stats.json` stores a fingerprint of the engine's rules. Change a rule without running `npm run calibrate` and the tests fail.
6. **The browser draws, the server decides.** No trading rule lives in page code.

## Life of a pattern

```mermaid
stateDiagram-v2
  [*] --> Forming
  Forming --> Waiting: price within 1 ATR of the line
  Waiting --> Forming: price moves away
  Forming --> Confirming: candle closes past the line
  Waiting --> Confirming: candle closes past the line
  Confirming --> Confirmed: 2 more candles hold
  Confirming --> Cancelled: a candle closes back inside
  Forming --> Cancelled: expired or broke the wrong way
  Waiting --> Cancelled: expired or broke the wrong way
  Confirmed --> TooLate: half the move is done, or 5 candles pass
  Confirmed --> Finished: target, stop or time limit
  TooLate --> Finished: target, stop or time limit
```

ATR is the average size of a candle over the last 14. Staircases are the exception: they describe a trend and have no breakout, so they never ask for an entry.

## One request, start to finish

```mermaid
sequenceDiagram
  participant B as Browser
  participant F as forecast
  participant M as market
  participant E as engine
  participant V as evidence
  B->>F: chart("PTT.BK", auto)
  F->>M: series for 1h, 4h, 1d, 1wk
  M-->>F: closed candles, live candle, trading hours
  F->>E: read(candles) for each timeframe
  E-->>F: open patterns, direction, state
  F->>V: recordOf(call) for each timeframe
  V-->>F: hit rate, guessing rate, grade
  F-->>B: best timeframe, its patterns, its record
```

Auto ranks timeframes by record first, then by how complete the pattern is. It marks a timeframe down when the next larger one points the other way.

## Interfaces

```ts
// engine
function read(candles: Candle[]): Reading;

interface Reading {
  dir: -1 | 0 | 1;        // 0 = no pattern, or patterns disagree
  open: OpenPattern[];    // strongest first: name, dir, state, line, target, stop, outline
  past: FinishedCall[];
}

// market: Yahoo for live use, recorded files for tests and the back-test
interface Market {
  series(symbol: string, timeframe: Timeframe): Promise<Series>;
  search(text: string): Promise<Found[]>;
}

// evidence
interface Evidence {
  recordOf(timeframe: Timeframe, call: Call): TrackRecord | null;   // null = never tested
}

// forecast: everything it needs is handed in, so tests run offline at any chosen time
function createForecaster(needs: { market: Market; evidence: Evidence; now: () => number }): {
  chart(symbol: string, timeframe: Timeframe | 'auto'): Promise<Forecast>;
  scan(list: Watched[]): Promise<Ranked[]>;
};
```

Inside `engine`, every pattern is one file that exports one function, `(chart) => Setup[]`. Bearish versions run the same rule on an upside-down chart, so each rule is written once. Adding a pattern is one new file and one line in a list.

## Folders

```text
src/
  engine/      index.ts, chart.ts, follow.ts, patterns/ (one file per pattern)
  market/      index.ts, yahoo.ts, recorded.ts, calendar.ts
  evidence/    index.ts, measure.ts
  forecast/    index.ts, timeframe.ts
  web/         server.ts, watchlist.ts
public/        the page: app.js, chart.js, style.css
scripts/       calibrate.ts
data/          stats.json
test/          mirrors src/, plus rules.test.ts for the rules above
```

## When something goes wrong

| Case | What you see |
|---|---|
| Yahoo is down or blocks us | Last good prices, marked with their time |
| One timeframe fails | The others still answer |
| Unknown symbol | A plain error, and nothing is added to the watchlist |
| Too little history (15m) | The pattern, marked "not tested" |
| Market closed | Last reading, and when trading starts again |

## Privacy and safety

- The server listens on `127.0.0.1` only and refuses requests for any other host name.
- It serves a fixed list of files, so no request can reach the rest of the disk.
- The watchlist lives in `.local/`, which git ignores. This repository is public; what you watch is not.

## Decisions

| Chosen | Instead of | Why |
|---|---|---|
| Rules | A trained model | The 11 patterns are geometry, and a rule can be checked by eye |
| A JSON file for evidence | A database | Written by one script, read once at start |
| Plain page code | React | One screen and little state |
| The page asks every minute | A push connection | One user, and patterns only change when a candle closes |
| Alerts from the open page | A background service | Nothing to install. The cost: no alerts while the page is closed |

## Getting there

Each step leaves the tests passing and is its own commit.

1. **Split the engine** into one file per pattern behind `read()`.
2. **Split `market`** so Yahoo and recorded prices fit the same interface.
3. **Move statistics** to `evidence`, with the rules fingerprint.
4. **Build `forecast`** from today's `answer.ts`, tested offline.
5. **Build the page** on top.
