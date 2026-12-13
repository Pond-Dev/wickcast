# Wickcast architecture

Wickcast answers one question about gold and Bitcoin: **is the entry of a chart pattern open right now, and how often was that kind of call right before?**

It runs on one computer, for one person, and never places orders.

## The parts

Arrows point at what a part is allowed to use. They never point back.

```mermaid
flowchart TD
  page["public<br/>the page: draws, never decides"]
  server["src/server.ts<br/>HTTP on this computer only"]
  forecast["src/forecast<br/>picks the timeframe, explains each pattern"]
  data["src/data<br/>prices and trading hours"]
  engine["src/engine<br/>finds and follows the 11 patterns"]
  calibrate["scripts/calibrate.ts<br/>back-test on 64 markets"]
  yahoo[("Yahoo Finance")]
  stats[("data/stats.json")]

  page --> server --> forecast
  server --> data
  forecast --> data
  forecast --> engine
  forecast --> stats
  data --> yahoo
  calibrate --> data
  calibrate --> engine
  calibrate --> stats
```

| Part | What it hides from the others |
|---|---|
| `src/engine` | Swings, pattern rules, duplicates, breakouts, stops, targets, and the statistics on past calls |
| `src/data` | Yahoo's quirks, retries, reuse of recent prices, trading hours, which candle is still open |
| `src/forecast` | Choosing a timeframe, and turning a pattern into levels, a range of outcomes and a record |
| `src/server.ts` | Request checks and the list of files that may be served |
| `public` | Drawing. `wording.js` holds every sentence, so the text can be tested without a browser |

## Inside the engine

| File | Its one job |
|---|---|
| `indicators.ts` | Candle size (ATR), swing highs and lows, fitted lines and curves |
| `patterns/` | One file per kind of pattern, with all its limits named at the top |
| `detect.ts` | Runs every pattern rule and sorts what they find |
| `follow.ts` | Follows each pattern to its breakout, confirmation and end |
| `reading.ts` | Combines the open patterns into one answer |
| `samples.ts` | Collects every past call and how it turned out |
| `stats.ts` | Compares those calls with guessing and grades them |
| `rules.ts` | A fingerprint of all the files above |

Each rule is written once, for one direction. The opposite pattern is found by running the same rule on an upside-down chart. Adding a pattern takes one new file and one line in `detect.ts`.

## Rules that keep it honest

These matter more than the folder names. A test guards each of the first five.

1. **No peeking.** An answer at candle *n* uses candles up to *n* and nothing later.
2. **Closed candles decide.** The candle still forming is drawn, can show that price is past a line, and can take an open entry away. It never confirms one.
3. **Every call comes with its record**, or with a plain statement that it was never tested.
4. **Records match the rules that made them.** `stats.json` stores the fingerprint of the engine. Change the engine without running `npm run calibrate` and the tests fail.
5. **"Better than guessing" has to hold twice:** clearly on the older 70% of history, and again on the newer 30%.
6. **The engine is pure.** Candles in, reading out: no network and no clock. The back-test and the page run the same code.
7. **The page draws, the server decides.** No trading rule lives in page code.

## Life of a pattern

```mermaid
stateDiagram-v2
  [*] --> Forming
  Forming --> Waiting: price within 1 ATR of the line
  Waiting --> Forming: price moves away
  Forming --> Confirming: a candle closes past the line
  Waiting --> Confirming: a candle closes past the line
  Confirming --> Confirmed: 2 more candles hold
  Confirming --> Ended: a candle closes back inside
  Forming --> Ended: expired, or broke the wrong way
  Waiting --> Ended: expired, or broke the wrong way
  Confirmed --> Missed: half the move is done, or 5 candles pass
  Confirmed --> Ended: target, stop or time limit
  Missed --> Ended: target, stop or time limit
```

ATR is the average size of the last 14 candles. Staircases are the exception: they describe a trend and have no breakout, so they never ask for an entry.

A missed pattern is followed to its end, but it is not shown and has no say in the answer.

## One request

```mermaid
sequenceDiagram
  participant P as Page
  participant S as server
  participant F as forecast
  participant D as data
  participant E as engine
  P->>S: GET /api/forecast?market=gold&timeframe=auto
  S->>F: forecast(auto, price loader, now)
  F->>D: candles of all four timeframes, and daily prices
  D-->>F: closed candles, open candle, trading hours
  F->>E: read each chart
  E-->>F: open patterns and one answer per timeframe
  F->>F: look up records, rank the timeframes
  F-->>P: best timeframe, its patterns, levels and record
```

Auto compares the 1-hour and 4-hour charts. It ranks a timeframe by the record of its pattern first, then by how close the pattern is to a decision. It marks a timeframe down when the next larger one points the other way.

The page asks again every minute. Alerts compare each look with the one before.

## When something goes wrong

| Case | What you see |
|---|---|
| Yahoo is down or blocks us | The last good prices, with their time |
| Yahoo never answered yet | The reason, and another try every minute |
| One timeframe fails | The others still answer, and that one says "No prices" |
| The server was stopped | The last answer stays, with a message |
| The market is closed | The last reading, and when trading starts again |

## Safety

- The server listens on `127.0.0.1` only and refuses requests for any other host name.
- It serves a fixed list of files, so no request can reach the rest of the disk.
- Page text is inserted as text, never as HTML, and the browser may only load files from this server.

## Decisions

| Chosen | Instead of | Why |
|---|---|---|
| Rules | A trained model | The 11 patterns are geometry, and a rule can be checked by eye |
| TypeScript run directly by Node | A build step | Nothing to compile or configure |
| A JSON file for records | A database | Written by one script, read once at start |
| Plain page code | React | One screen and little state |
| The page asks every minute | A push connection | One user, and patterns only change when a candle closes |
| Alerts from the open page | A background service | Nothing to install. The cost: no alerts while the page is closed |
| Auto from 1 hour up | All four timeframes | Replayed over one week of gold, 5m and 15m made Auto change its pick 101 times instead of 8 |
| Alerts from 1 hour up, and for the chart on screen | All four timeframes | 5m alone would send about 60 to 100 alerts a week per market, which only helps someone who is watching it |
| Daily prices without a chart | No daily prices | Today's change is measured from yesterday's close |
