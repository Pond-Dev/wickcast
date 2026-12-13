# Wickcast

A TradingView indicator that finds 11 classic chart patterns and shows where to enter, take profit and stop.

It works on any market and timeframe. It never places orders.

## What testing says

On 64 markets and about 1.5 million candles (5 minutes to 4 hours), **no pattern clearly beat guessing**. Most calls land within a few points of what guessing scores, and that is before trading costs.

Treat an entry as an idea to check, not a signal to follow. This is not financial advice.

The indicator shows its own record on your chart too: how many past entries won, and what they add up to before spread.

## Add it to a chart

1. Open a chart on [TradingView](https://www.tradingview.com/chart/) and sign in. A free account is enough.
2. Open **Pine Editor**, remove what is there, and paste all of [wickcast.pine](wickcast.pine).
3. Press **Save**, then **Add to chart**.

## What it shows

The text is in Thai. The patterns keep their English names, so they can be looked up.

- **The panel** in the top right corner says whether an entry is open right now, or what to wait for. It turns green for up or red for down only while an entry is open. Below that are the open patterns, the breakout, target and stop of the strongest one, and the record on this chart. Point at a pattern's name to read what it is.
- **The strongest pattern** is drawn on the chart in blue, with its breakout, target and stop.
- **▲ and ▼** mark every entry. The green area behind one is what the target would gain, the red area is what the stop would lose. Both end where the trade ended.

An entry counts as missed five candles after it opened, or once price is halfway to the target. Its pattern then leaves the panel. Its trade stays on the chart until it ends.

## Alerts

1. Press **Alert** on the chart.
2. As the condition, choose **Wickcast** and then **Any alert() function call**.
3. Pick a sound under the notification settings.

One alert covers one market on one timeframe. It fires when the candle that confirms an entry closes. TradingView's free plan may not include alerts from indicators, so check your plan.

## How an entry is found

1. Find swing highs and lows, then match them against the 11 patterns.
2. Wait for a candle to close past the pattern's line.
3. Wait for two more candles to hold past it.
4. Set the target from the pattern's height and the stop at the last swing.

Only closed candles can create, confirm or end a pattern, so past entries never move. The candle that is still open can only close an entry early, when price runs off.

The patterns follow [11 chart patterns you should know](https://www.forex.com/en/learn-trading/11-chart-patterns-you-should-know/). The exact thresholds are this project's own.

## Change it

Everything is in `wickcast.pine`. Start reading at the bottom, under "EVERY CANDLE".

The tests run the indicator on this computer with [PineTS](https://github.com/LuxAlgo/PineTS), without TradingView. They need [Node](https://nodejs.org) 24 or newer.

```bash
npm install
npm test
```

## The earlier web app

Wickcast began as a web app with its own charts. It is gone from this branch, and so are the scripts behind the test results above. Both are still in [the last commit that had them](https://github.com/Pond-Dev/wickcast/tree/3f49fdd9ec78eaa15d610586217e271b1326e92b).
