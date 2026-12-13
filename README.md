# Wickcast

Finds 11 classic chart patterns on gold and Bitcoin, says which way price may go next, and shows how often that call was right in the past.

It runs on your own computer, for one person. It never places orders.

![Wickcast showing a symmetrical triangle on the 1-hour Bitcoin chart](docs/screenshot.png)

## What testing says

On 64 markets and about 1.5 million candles (5 minutes to 4 hours), **no pattern clearly beat guessing**. Most calls land within a few points of what guessing scores. Trading costs are not included and would make results worse.

Treat a call as an idea to check, not a signal to follow. This is not financial advice.

## Start

Needs [Node](https://nodejs.org) 24 or newer.

```bash
npm install
npm start
```

Then open http://localhost:4173.

## What the page shows

The page is in Thai. The patterns keep their English names, so they can be looked up.

- **Four timeframes**: 5 minutes, 15 minutes, 1 hour and 4 hours, each with its own call.
- **Auto** compares the 1-hour and 4-hour charts and opens the one closest to a decision. The two smallest are left out, because their calls change too often.
- **The answer**: whether a pattern's entry is open right now, or what to wait for until then. It turns green for up or red for down only while it is open. Everything else stays grey.
- **The open patterns**, and where each one stands: forming, waiting (close to its line), confirming (broke out, two more closes needed) or entry open. A click draws that one on the chart. Once an entry is missed, its pattern disappears.
- **Levels** of the chosen pattern: the price it needs to close past, the target, the stop, the time until the next candle closes, and how often such a call was right next to what guessing scores.
- **The trade** of an open entry, drawn on the chart: what the target would gain in green, and what the stop would lose in red, both from the price right now.
- **A popup** that explains the chosen pattern with a small drawing, and holds its full record and a checklist.
- **The watchlist**: the price of both markets, today's change and what Auto says about each.
- **Alerts** in the browser when a pattern on either market gets close to its line or its entry opens. An open entry also plays a sound, rising for up and falling for down, and the page moves to its chart. They cover the timeframes that Auto compares, and any other one while its chart is on screen. The page has to stay open, and after a reload the browser needs one click before it lets the page make a sound.

## How a call is made

1. Find swing highs and lows, then match them against the 11 patterns.
2. Wait for a candle to close past the pattern's line.
3. Wait for two more candles to hold past it.
4. Set the target from the pattern's height and the stop at the last swing.

Every step uses only candles that had closed at that moment. A test replays random charts and fails if a later candle ever changes an earlier answer.

The live price can only take an entry away: it counts as missed once price is halfway to the target, or has touched the target or the stop.

The patterns follow [11 chart patterns you should know](https://www.forex.com/en/learn-trading/11-chart-patterns-you-should-know/). The exact thresholds are this project's own.

## Good to know

- Prices come from Yahoo Finance's unofficial chart service. It is meant for personal use and can stop working without notice.
- Gold is the COMEX future (`GC=F`), because Yahoo has no spot gold price. It can differ from your broker's XAU/USD by some dollars.
- The 5-minute and 15-minute records cover only about 3 months, because Yahoo keeps no more. Trust them less than the larger timeframes.

## Commands

```bash
npm test             # everything, offline
npm run typecheck
npm run calibrate    # re-measure every pattern, writes data/stats.json
```

Run `npm run calibrate` after changing anything in `src/engine`. The tests fail until the stored records match the rules again.

How the parts fit together is in [docs/architecture.md](docs/architecture.md).

Charts are drawn with [Lightweight Charts™](https://github.com/tradingview/lightweight-charts) by TradingView. The page layout is modelled on TradingView's chart page, but Wickcast is not connected to TradingView.
