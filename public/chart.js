import { CandlestickSeries, CrosshairMode, HistogramSeries, LineStyle, createChart } from '/vendor/lightweight-charts.js';
import { DATE_LOCALE, formatPercent, formatPrice } from './format.js';
import { STOP_LOSS, TARGET, breakoutName, isEntryOpen } from './wording.js';

/** The view is this many times as long as the leading pattern, so the pattern stands out and its past stays visible. */
const VIEW_PER_LEAD = 2.2;
/** The other open patterns only have to fit. */
const VIEW_PER_PATTERN = 1.1;
const MIN_CANDLES_IN_VIEW = 80;
/** Narrower candles turn into lines, in pixels. */
const MIN_CANDLE_WIDTH = 4;
/** The volume bars keep to the bottom of the chart, under the candles. */
const VOLUME_TOP = 0.82;
/** Distance of the "อีก 10 แท่ง" label from the top, level with the legend, in pixels. */
const FUTURE_LABEL_TOP = 20;
/** A lower zone has no room for its percentage, in pixels. */
const ZONE_LABEL_HEIGHT = 18;
/** How long the newest candle takes to slide to a new price. */
const SLIDE_MS = 500;

/** Colours live in style.css, so the chart and the page cannot drift apart. */
const cssColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
const directionColor = (direction) => cssColor(direction > 0 ? 'up' : direction < 0 ? 'down' : 'unclear');

/**
 * A candlestick chart that can show one answer of the server with one of its patterns.
 * `onCandle` gets the candle under the cursor and the one before it, or the latest two without a cursor.
 */
export function createPriceChart(container, onCandle) {
  const chart = createChart(container, chartOptions());
  const volumeSeries = chart.addSeries(HistogramSeries, volumeOptions());
  volumeSeries.priceScale().applyOptions({ scaleMargins: { top: VOLUME_TOP, bottom: 0 } });
  const series = chart.addSeries(CandlestickSeries, candleOptions());
  const overlay = new PatternOverlay(chart, series);
  series.attachPrimitive(overlay);
  let levelLines = [];
  let framedView = null;
  let shownCandles = [];
  let cursorIndex = null;
  chart.subscribeCrosshairMove(({ logical }) => {
    cursorIndex = logical;
    reportCandle();
  });

  function reportCandle() {
    const position = shownCandles[cursorIndex] ? cursorIndex : shownCandles.length - 1;
    onCandle(shownCandles[position], shownCandles[position - 1]);
  }

  /** `view` names what is on screen. While it stays the same, the user's own zoom is kept. */
  function show(answer, pattern, view) {
    const isSameView = framedView === view;
    const previousCandle = shownCandles.at(-1);
    const toChartTime = chartTimeConverter(answer.priceTime);
    series.setData([
      ...answer.candles.map(({ time, open, high, low, close }) => ({ time: toChartTime(time), open, high, low, close })),
      ...answer.futureTimes.map((time) => ({ time: toChartTime(time) })),
    ]);
    volumeSeries.setData(
      answer.candles.map(({ time, open, close, volume }) => ({
        time: toChartTime(time),
        value: volume,
        color: cssColor(close >= open ? 'up-volume' : 'down-volume'),
      })),
    );
    shownCandles = answer.candles;
    reportCandle();
    overlay.show({
      pattern,
      openPatterns: answer.patterns,
      future: { lastIndex: answer.candles.length - 1, horizon: answer.horizonCandles },
      trade: openTradeOf(answer, pattern),
    });

    levelLines.forEach((line) => series.removePriceLine(line));
    levelLines = (pattern ? levelsOf(pattern) : []).map((level) => series.createPriceLine(level));

    if (isSameView) {
      slideNewestCandle(previousCandle, toChartTime);
    } else {
      frame(answer);
      framedView = view;
    }
  }

  /** Moves the newest candle from its previous price to the one just set, instead of jumping there. */
  function slideNewestCandle(previous, toChartTime) {
    const candles = shownCandles;
    const newest = candles.at(-1);
    const hasMoved = previous.time === newest.time && previous.close !== newest.close;
    if (!hasMoved || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const startedAt = performance.now();
    const drawStep = (now) => {
      const wasReplaced = shownCandles !== candles;
      if (wasReplaced) return;
      const progress = Math.min(1, Math.max(0, now - startedAt) / SLIDE_MS);
      const slowingDown = 1 - (1 - progress) ** 3;
      const between = (field) => previous[field] + (newest[field] - previous[field]) * slowingDown;
      const candle = { time: toChartTime(newest.time), open: newest.open, high: between('high'), low: between('low'), close: between('close') };
      // The empty candles on the right come after this one, so for the library it is an update of the past.
      series.update(candle, true);
      if (progress < 1) requestAnimationFrame(drawStep);
    };
    drawStep(startedAt);
  }

  /** Fits every open pattern, so that choosing another one does not have to move the chart. */
  function frame({ candles, futureTimes, patterns, leadIndex }) {
    const end = candles.length - 1 + futureTimes.length;
    const viewOf = (pattern, position) => (end - startOf(pattern)) * (position === leadIndex ? VIEW_PER_LEAD : VIEW_PER_PATTERN);
    const wantedCandles = Math.max(MIN_CANDLES_IN_VIEW, ...patterns.map(viewOf));
    const mostCandles = Math.min(end, container.clientWidth / MIN_CANDLE_WIDTH);
    chart.timeScale().setVisibleLogicalRange({ from: end - Math.min(wantedCandles, mostCandles), to: end });
    // Dragging the price axis turns this off, and the old prices would flatten the candles of the new view.
    series.priceScale().applyOptions({ autoScale: true });
  }

  return { show };
}

/** The trade that an open entry offers at the price right now. */
function openTradeOf({ price, reading }, pattern) {
  const canEnter = pattern !== null && isEntryOpen({ phase: pattern.phase, hasConflict: reading.hasConflict });
  return canEnter ? { price, target: pattern.target, stop: pattern.stop } : null;
}

const startOf = ({ outline, edges }) => Math.min(...outline.map(([index]) => index), ...edges.map(([fromIndex]) => fromIndex));

function levelsOf({ direction, breakoutIndex, linePrice, breakUpPrice, breakDownPrice, target, stop }) {
  const solid = { lineStyle: LineStyle.Solid, lineWidth: 1, axisLabelVisible: true };
  const dashed = { ...solid, lineStyle: LineStyle.Dashed };
  const levels = [];
  if (breakoutIndex !== null) {
    levels.push({ ...solid, price: linePrice, color: cssColor('pattern'), title: breakoutName(direction) });
  } else {
    if (breakUpPrice !== null && direction >= 0) levels.push({ ...solid, price: breakUpPrice, color: cssColor('pattern'), title: breakoutName(1) });
    if (breakDownPrice !== null && direction <= 0) levels.push({ ...solid, price: breakDownPrice, color: cssColor('pattern'), title: breakoutName(-1) });
  }
  if (target !== null) levels.push({ ...dashed, price: target, color: cssColor('up'), title: TARGET });
  if (stop !== null) levels.push({ ...dashed, price: stop, color: cssColor('down'), title: STOP_LOSS });
  return levels;
}

/**
 * The chart library only knows UTC, so candles are moved to the viewer's clock.
 * One offset serves the whole chart, so a clock change cannot repeat an hour.
 */
function chartTimeConverter(priceTime) {
  const offset = new Date(priceTime * 1000).getTimezoneOffset() * -60;
  return (time) => time + offset;
}

/** Draws the pattern, the candles a call speaks for, and on them the open trade or where price went after similar calls. */
class PatternOverlay {
  #chart;
  #series;
  #pattern = null;
  #openPatterns = [];
  #future = null;
  #trade = null;
  #requestUpdate = () => {};

  constructor(chart, series) {
    this.#chart = chart;
    this.#series = series;
  }

  attached({ requestUpdate }) {
    this.#requestUpdate = requestUpdate;
  }

  show({ pattern, openPatterns, future, trade }) {
    this.#pattern = pattern;
    this.#openPatterns = openPatterns;
    this.#future = future;
    this.#trade = trade;
    this.#requestUpdate();
  }

  paneViews() {
    const viewOf = (layer, draw) => ({
      zOrder: () => layer,
      renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => draw(context, mediaSize)) }),
    });
    return [
      viewOf('bottom', (context, { height }) => {
        this.#drawFuture(context, height);
        this.#drawRange(context);
        this.#drawTrade(context);
      }),
      viewOf('top', (context) => {
        this.#drawFutureLabel(context);
        this.#drawPattern(context);
      }),
    ];
  }

  /** Keeps the target, the stop and the range of outcomes of every open pattern in view, whichever one is drawn. */
  autoscaleInfo() {
    const pricesOf = ({ target, stop, range }) => [target, stop, ...(range?.steps ?? []).flatMap(({ low, high }) => [low, high])];
    const prices = this.#openPatterns.flatMap(pricesOf).filter((price) => price !== null);
    if (prices.length === 0) return null;
    return { priceRange: { minValue: Math.min(...prices), maxValue: Math.max(...prices) } };
  }

  /** Marks the candles that have not happened yet but that the call is about. */
  #drawFuture(context, height) {
    if (!this.#future) return;
    const [left, right] = this.#futureEdges();
    context.fillStyle = cssColor('future');
    context.fillRect(left, 0, right - left, height);
  }

  #drawFutureLabel(context) {
    if (!this.#future) return;
    const [left, right] = this.#futureEdges();
    context.fillStyle = cssColor('soft');
    context.font = `12px ${getComputedStyle(document.body).fontFamily}`;
    context.textAlign = 'center';
    context.fillText(`อีก ${this.#future.horizon} แท่ง`, (left + right) / 2, FUTURE_LABEL_TOP);
  }

  #futureEdges() {
    const { lastIndex, horizon } = this.#future;
    return [this.#toX(lastIndex + 0.5), this.#toX(lastIndex + horizon + 0.5)];
  }

  #drawRange(context) {
    if (!this.#pattern?.range) return;
    const { direction, range } = this.#pattern;
    const callPoint = [range.fromIndex, range.fromPrice];
    const pointsOf = (bound) => range.steps.map((step, i) => [range.fromIndex + i + 1, step[bound]]);
    const color = directionColor(direction);

    this.#trace(context, [callPoint, ...pointsOf('high'), ...pointsOf('low').reverse()]);
    context.globalAlpha = 0.2;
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

  /** What an open entry can gain in green and lose in red. */
  #drawTrade(context) {
    if (!this.#trade) return;
    const { price, target, stop } = this.#trade;
    const shareOf = (level) => formatPercent(Math.abs(level - price) / price, 1);
    this.#drawZone(context, [price, target], 'up', `+${shareOf(target)}`);
    this.#drawZone(context, [price, stop], 'down', `−${shareOf(stop)}`);
  }

  #drawZone(context, prices, color, label) {
    const [left, right] = this.#futureEdges();
    const top = this.#series.priceToCoordinate(Math.max(...prices));
    const bottom = this.#series.priceToCoordinate(Math.min(...prices));
    context.globalAlpha = 0.25;
    context.fillStyle = cssColor(color);
    context.fillRect(left, top, right - left, bottom - top);
    context.globalAlpha = 1;
    if (bottom - top < ZONE_LABEL_HEIGHT) return;

    context.fillStyle = cssColor(`${color}-text`);
    context.font = `700 12px ${getComputedStyle(document.body).fontFamily}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, (left + right) / 2, (top + bottom) / 2);
    context.textBaseline = 'alphabetic';
  }

  #drawPattern(context) {
    if (!this.#pattern) return;
    const { outline, edges, breakoutIndex, linePrice } = this.#pattern;
    context.strokeStyle = cssColor('pattern');
    context.lineWidth = 2;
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
    context.strokeStyle = cssColor('paper');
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
  const gridLine = { color: cssColor('line'), style: LineStyle.Dotted };
  const cursorLine = { labelBackgroundColor: cssColor('ink') };
  return {
    autoSize: true,
    layout: {
      background: { color: cssColor('paper') },
      textColor: cssColor('ink'),
      fontFamily: getComputedStyle(document.body).fontFamily,
      fontSize: 12,
    },
    grid: { vertLines: gridLine, horzLines: gridLine },
    // Room for the legend at the top and for the volume at the bottom.
    rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.16 } },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
    crosshair: { mode: CrosshairMode.Normal, vertLine: cursorLine, horzLine: cursorLine },
    localization: { locale: DATE_LOCALE, dateFormat: 'dd MMM yyyy', priceFormatter: formatPrice },
    // The page itself must keep scrolling on a phone.
    handleScroll: { vertTouchDrag: false },
  };
}

function candleOptions() {
  return {
    upColor: cssColor('up'),
    borderUpColor: cssColor('up'),
    wickUpColor: cssColor('up'),
    downColor: cssColor('down'),
    borderDownColor: cssColor('down'),
    wickDownColor: cssColor('down'),
    priceLineStyle: LineStyle.Dotted,
  };
}

/** An own price scale, so that volume does not squeeze the prices. */
function volumeOptions() {
  return { priceScaleId: 'volume', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false };
}
