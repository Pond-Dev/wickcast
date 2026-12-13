import { CandlestickSeries, CrosshairMode, LineStyle, createChart } from '/vendor/lightweight-charts.js';
import { formatPrice } from './format.js';

const HOUR = 3600;
const INTRADAY_TIMEFRAMES = ['15m', '1h', '4h'];
/** Room per candle that keeps single candles readable, in pixels. */
const COMFORTABLE_CANDLE_WIDTH = 8;
const CANDLES_BEFORE_PATTERN = 12;

/** Colours live in style.css, so the chart and the page cannot drift apart. */
const cssColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
const directionColor = (direction) => cssColor(direction > 0 ? 'up' : direction < 0 ? 'down' : 'unclear');

/** A candlestick chart that can show one answer of the server with one of its patterns. */
export function createPriceChart(container) {
  const chart = createChart(container, chartOptions());
  const series = chart.addSeries(CandlestickSeries, candleOptions());
  const overlay = new PatternOverlay(chart, series);
  series.attachPrimitive(overlay);
  let levelLines = [];
  let framedView = null;

  function show(answer, pattern, view) {
    const toChartTime = chartTimeConverter(answer.timeframe, answer.timezone, answer.priceTime);
    series.setData([
      ...answer.candles.map(({ time, open, high, low, close }) => ({ time: toChartTime(time), open, high, low, close })),
      ...answer.futureTimes.map((time) => ({ time: toChartTime(time) })),
    ]);
    overlay.setPattern(pattern);

    levelLines.forEach((line) => series.removePriceLine(line));
    levelLines = (pattern ? levelsOf(pattern) : []).map((level) => series.createPriceLine(level));

    // Keep the user's own zoom while the same thing is on screen.
    if (framedView !== view) {
      frame(answer, pattern);
      framedView = view;
    }
  }

  function frame({ candles, futureTimes }, pattern) {
    const lastIndex = candles.length - 1;
    const fittingCandles = Math.floor(container.clientWidth / COMFORTABLE_CANDLE_WIDTH);
    const firstByWidth = lastIndex + futureTimes.length - fittingCandles;
    const firstByPattern = pattern ? startOf(pattern) - CANDLES_BEFORE_PATTERN : firstByWidth;
    chart.timeScale().setVisibleLogicalRange({ from: Math.min(firstByWidth, firstByPattern), to: lastIndex + futureTimes.length });
  }

  return { show };
}

const startOf = ({ outline, edges }) => Math.min(...outline.map(([index]) => index), ...edges.map(([fromIndex]) => fromIndex));

function levelsOf({ direction, breakoutIndex, linePrice, breakUpPrice, breakDownPrice, target, stop }) {
  const solid = { lineStyle: LineStyle.Solid, lineWidth: 1, axisLabelVisible: true };
  const dashed = { ...solid, lineStyle: LineStyle.Dashed };
  const levels = [];
  if (breakoutIndex !== null) {
    levels.push({ ...solid, price: linePrice, color: cssColor('pattern'), title: 'Broke out' });
  } else {
    if (breakUpPrice !== null && direction >= 0) levels.push({ ...solid, price: breakUpPrice, color: cssColor('pattern'), title: 'Up above' });
    if (breakDownPrice !== null && direction <= 0) levels.push({ ...solid, price: breakDownPrice, color: cssColor('pattern'), title: 'Down below' });
  }
  if (target !== null) levels.push({ ...dashed, price: target, color: directionColor(direction), title: 'Target' });
  if (stop !== null) levels.push({ ...dashed, price: stop, color: cssColor('ink'), title: 'Stop' });
  return levels;
}

/**
 * The chart library only knows UTC. Intraday candles are moved to the viewer's clock, longer ones become
 * the trading date at the exchange. One offset serves the whole chart, so a clock change cannot repeat an hour.
 */
function chartTimeConverter(timeframe, timezone, priceTime) {
  if (INTRADAY_TIMEFRAMES.includes(timeframe)) {
    const offset = new Date(priceTime * 1000).getTimezoneOffset() * -60;
    return (time) => time + offset;
  }
  const isoDate = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  // After a clock change a day can start at 23:00 the evening before. Three hours later it is surely the right date.
  return (time) => isoDate.format((time + 3 * HOUR) * 1000);
}

/** Draws the pattern itself and where price went after similar calls. */
class PatternOverlay {
  #chart;
  #series;
  #pattern = null;
  #requestUpdate = () => {};

  constructor(chart, series) {
    this.#chart = chart;
    this.#series = series;
  }

  attached({ requestUpdate }) {
    this.#requestUpdate = requestUpdate;
  }

  setPattern(pattern) {
    this.#pattern = pattern;
    this.#requestUpdate();
  }

  paneViews() {
    const viewOf = (layer, draw) => ({
      zOrder: () => layer,
      renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context }) => draw(context)) }),
    });
    return [viewOf('bottom', (context) => this.#drawRange(context)), viewOf('top', (context) => this.#drawPattern(context))];
  }

  /** Keeps the target, the stop and the range of outcomes in view. */
  autoscaleInfo() {
    if (!this.#pattern) return null;
    const { target, stop, range } = this.#pattern;
    const rangePrices = (range?.steps ?? []).flatMap(({ low, high }) => [low, high]);
    const prices = [target, stop, ...rangePrices].filter((price) => price !== null);
    if (prices.length === 0) return null;
    return { priceRange: { minValue: Math.min(...prices), maxValue: Math.max(...prices) } };
  }

  #drawRange(context) {
    if (!this.#pattern?.range) return;
    const { direction, range } = this.#pattern;
    const callPoint = [range.fromIndex, range.fromPrice];
    const pointsOf = (bound) => range.steps.map((step, i) => [range.fromIndex + i + 1, step[bound]]);
    const color = directionColor(direction);

    this.#trace(context, [callPoint, ...pointsOf('high'), ...pointsOf('low').reverse()]);
    context.globalAlpha = 0.14;
    context.fillStyle = color;
    context.fill();
    context.globalAlpha = 1;

    this.#trace(context, [callPoint, ...pointsOf('middle')]);
    context.setLineDash([7, 6]);
    context.lineWidth = 2;
    context.strokeStyle = color;
    context.stroke();
    context.setLineDash([]);
  }

  #drawPattern(context) {
    if (!this.#pattern) return;
    const { outline, edges, breakoutIndex, linePrice } = this.#pattern;
    context.strokeStyle = cssColor('pattern');
    context.lineWidth = 2.5;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    for (const [fromIndex, fromPrice, toIndex, toPrice] of edges) {
      this.#trace(context, [[fromIndex, fromPrice], [toIndex, toPrice]]);
      context.stroke();
    }
    if (outline.length > 0) {
      this.#trace(context, outline);
      context.stroke();
    }
    if (breakoutIndex !== null) this.#drawDot(context, breakoutIndex, linePrice);
  }

  #drawDot(context, index, price) {
    context.beginPath();
    context.arc(this.#toX(index), this.#series.priceToCoordinate(price), 5, 0, 2 * Math.PI);
    context.fillStyle = cssColor('pattern');
    context.strokeStyle = cssColor('ground');
    context.lineWidth = 2;
    context.fill();
    context.stroke();
  }

  #trace(context, points) {
    context.beginPath();
    for (const [index, price] of points) context.lineTo(this.#toX(index), this.#series.priceToCoordinate(price));
  }

  /** The library only places whole candles, but curves have points between them. */
  #toX(index) {
    const timeScale = this.#chart.timeScale();
    const before = Math.floor(index);
    const left = timeScale.logicalToCoordinate(before);
    const right = timeScale.logicalToCoordinate(before + 1);
    return left + (index - before) * (right - left);
  }
}

function chartOptions() {
  return {
    autoSize: true,
    layout: {
      background: { color: cssColor('ground') },
      textColor: cssColor('muted'),
      fontFamily: getComputedStyle(document.body).fontFamily,
      fontSize: 13,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: cssColor('panel') } },
    rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.06, bottom: 0.06 } },
    timeScale: { borderColor: cssColor('rule'), timeVisible: true, secondsVisible: false },
    crosshair: { mode: CrosshairMode.Normal },
    localization: { priceFormatter: formatPrice },
    // The page itself must keep scrolling on a phone.
    handleScroll: { vertTouchDrag: false },
  };
}

function candleOptions() {
  return {
    upColor: cssColor('ground'),
    borderUpColor: cssColor('up'),
    wickUpColor: cssColor('up'),
    downColor: cssColor('down'),
    borderDownColor: cssColor('down'),
    wickDownColor: cssColor('down'),
    priceLineVisible: false,
  };
}
