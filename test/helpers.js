import { readFileSync } from 'node:fs';
import { PineTS } from 'pinets';

const HOUR_MS = 3_600_000;
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const SCRIPT = read('../wickcast.pine') + read('./probe.pine');

/**
 * Runs the indicator over candles, as TradingView would.
 *
 * - `events`: what happened to every pattern, as reported by probe.pine.
 * - `entries`: the alerts a user would get, as `{ index, message }`.
 * - `panel`: the rows of the table in the corner, as it looks at the last candle.
 */
export async function runIndicator(candles, { isLastCandleOpen = false } = {}) {
  const lastIndex = candles.length - 1;
  const pine = new PineTS(
    candles.map((candle, index) => {
      const openTime = index * HOUR_MS;
      const isOpen = isLastCandleOpen && index === lastIndex;
      return { ...candle, openTime, closeTime: isOpen ? Date.now() + HOUR_MS : openTime + HOUR_MS - 1 };
    }),
    'TEST',
    '60',
  );
  // Alerts normally fire on the newest candle only. The tests want those of the past too.
  pine.setAlertMode('all');
  const { alerts, plots } = await pine.run(SCRIPT);

  const isEvent = ({ message }) => message.startsWith('{');
  return {
    events: alerts.filter(isEvent).map(({ message }) => JSON.parse(message)),
    entries: alerts.filter((alert) => !isEvent(alert)).map(({ bar_index, message }) => ({ index: bar_index, message })),
    panel: readPanel(plots),
  };
}

function readPanel(plots) {
  const tables = plots.__tables__.data.flatMap(({ value }) => value ?? []);
  const rows = tables.at(-1).cells.map((row) => row.map((cell) => cell?.text ?? '').filter(Boolean));
  return rows.filter((row) => row.length > 0);
}

/** Random numbers from 0 to 1 that are the same on every run. */
function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

const roundPrice = (price) => Math.round(price * 100) / 100;

function toCandle(open, high, low, close, volume) {
  return { open: roundPrice(open), high: roundPrice(high), low: roundPrice(low), close: roundPrice(close), volume };
}

/** Candles that walk in straight lines through the given [index, price] corners. */
export function drawCandles(corners) {
  const random = seededRandom(7);
  const candles = [];
  let open = corners[0][1];
  for (let index = 0; index <= corners.at(-1)[0]; index++) {
    const close = priceBetweenCorners(corners, index) + (random() - 0.5) * 0.4;
    candles.push(toCandle(open, Math.max(open, close) + 0.3, Math.min(open, close) - 0.3, close, 1000));
    open = close;
  }
  return candles;
}

function priceBetweenCorners(corners, index) {
  const next = corners.findIndex(([cornerIndex], position) => position > 0 && index <= cornerIndex);
  const [fromIndex, fromPrice] = corners[next - 1];
  const [toIndex, toPrice] = corners[next];
  return fromPrice + ((toPrice - fromPrice) * (index - fromIndex)) / (toIndex - fromIndex);
}

/** A market that moves at random. */
export function randomWalk(count, seed) {
  const random = seededRandom(seed);
  const bellCurve = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  const candles = [];
  let open = 1000;
  for (let index = 0; index < count; index++) {
    const close = open * Math.exp(bellCurve() * 0.012);
    const high = Math.max(open, close) * (1 + random() * 0.006);
    const low = Math.min(open, close) * (1 - random() * 0.006);
    candles.push(toCandle(open, high, low, close, 1000 + random() * 500));
    open = close;
  }
  return candles;
}
