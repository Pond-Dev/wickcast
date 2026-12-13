import { alertAboutChanges, areAlertsOn, toggleAlerts } from './alerts.js';
import { createPriceChart } from './chart.js';
import { renderDetails } from './details.js';
import { MARKET_NAMES, MARKET_SOURCES, TIMEFRAME_LABELS, formatMoment, formatPrice } from './format.js';
import { renderCandleValues } from './legend.js';
import { renderPatternToolbar } from './pattern-toolbar.js';
import { renderVerdict } from './verdict.js';
import { renderWatchlist } from './watchlist.js';
import { PATTERN_NAMES, PHASE_WORDS, describeChange, describePick, describeTest, describeVerdict } from './wording.js';

const REFRESH_MS = 60_000;

const page = {
  alerts: document.getElementById('alerts'),
  patternToolbar: document.getElementById('pattern-toolbar'),
  message: document.getElementById('message'),
  chart: document.getElementById('chart'),
  chartName: document.getElementById('chart-name'),
  candleValues: { prices: document.getElementById('candle-prices'), volume: document.getElementById('candle-volume') },
  patternName: document.getElementById('pattern-name'),
  testNote: document.getElementById('test-note'),
  watchlist: document.getElementById('watchlist'),
  marketName: document.getElementById('market-name'),
  marketSource: document.getElementById('market-source'),
  price: document.getElementById('price'),
  change: document.getElementById('change'),
  marketStatus: document.getElementById('market-status'),
  verdict: document.getElementById('verdict'),
  details: document.getElementById('details'),
  timeframeButtons: [...document.querySelectorAll('[data-timeframe]')],
};

/** `answer` is null until the first one for this market and timeframe has arrived. `autoAnswers` feeds the watchlist. */
const state = { ...readAddress(), answer: null, chosenPatternId: null, autoAnswers: {} };
let priceChart = null;

for (const button of page.timeframeButtons) {
  button.addEventListener('click', () => switchTo({ timeframe: button.dataset.timeframe }));
}
page.alerts.addEventListener('click', async () => {
  const problem = await toggleAlerts();
  renderAlertButton();
  showMessage(problem);
  // The first look only remembers the state of things, so take it now and not a minute from now.
  if (areAlertsOn()) loadWatchlist();
});
window.addEventListener('hashchange', () => switchTo(readAddress()));

renderAlertButton();
renderTimeframes();
showMarkets();
showMessage('กำลังโหลดราคา…');
refresh();
setInterval(refresh, REFRESH_MS);

/** The address ends in #gold/auto, so a reload or a bookmark opens the same view. */
function readAddress() {
  const [market, timeframe] = location.hash.slice(1).split('/');
  return {
    market: Object.hasOwn(MARKET_NAMES, market) ? market : 'gold',
    timeframe: Object.hasOwn(TIMEFRAME_LABELS, timeframe) ? timeframe : 'auto',
  };
}

function switchTo(change) {
  const next = { market: state.market, timeframe: state.timeframe, ...change };
  if (next.market === state.market && next.timeframe === state.timeframe) return;
  Object.assign(state, next, { answer: null, chosenPatternId: null });
  location.hash = `${state.market}/${state.timeframe}`;
  if (document.body.dataset.answer === 'current') document.body.dataset.answer = 'outdated';
  document.title = 'Wickcast';
  renderTimeframes();
  showMarkets();
  loadAnswer();
}

function refresh() {
  loadAnswer();
  loadWatchlist();
}

async function loadAnswer() {
  const { market, timeframe } = state;
  let answer = null;
  let problem = null;
  try {
    answer = await fetchForecast(market, timeframe);
  } catch (error) {
    problem = error.message;
  }
  const hasMovedOn = market !== state.market || timeframe !== state.timeframe;
  if (hasMovedOn) return;

  if (answer) {
    state.answer = answer;
    showMessage(null);
    render();
  } else if (state.answer) {
    showMessage(`${problem} ที่เห็นอยู่คือคำตอบล่าสุดที่โหลดได้`);
  } else {
    // What is on screen belongs to the previous market or timeframe.
    document.body.dataset.answer = 'missing';
    showMessage(problem);
  }
}

async function fetchForecast(market, timeframe) {
  let response;
  try {
    response = await fetch(`/api/forecast?market=${market}&timeframe=${timeframe}`);
  } catch {
    throw new Error('ติดต่อเซิร์ฟเวอร์ Wickcast ไม่ได้ ลองดูว่ายังเปิดอยู่ไหม');
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

/** Looks at both markets, whatever is on screen. The watchlist says when a look failed, and the next one is a minute away. */
async function loadWatchlist() {
  for (const market of Object.keys(MARKET_NAMES)) {
    const answer = await fetchForecast(market, 'auto').catch(() => null);
    state.autoAnswers[market] = answer;
    showMarkets();
    if (answer && areAlertsOn()) alertAboutChanges(market, answer.picks);
  }
}

function render() {
  const { answer, market } = state;
  const pattern = answer.patterns.find(({ id }) => id === state.chosenPatternId) ?? answer.patterns[answer.leadIndex] ?? null;
  const marketName = MARKET_NAMES[market];
  document.body.dataset.answer = 'current';

  renderTimeframes();
  renderPatternToolbar(page.patternToolbar, answer.patterns, pattern, choosePattern);
  renderChart(answer, pattern, marketName);
  renderQuote(answer);
  renderVerdict(page.verdict, answer);
  renderDetails(page.details, { answer, pattern, marketName, now: Date.now() / 1000 });
  page.testNote.textContent = describeTest(answer.tested);
  document.title = `${marketName} ${formatPrice(answer.price)}: ${describeVerdict(answer).word} | Wickcast`;
}

function choosePattern(pattern) {
  state.chosenPatternId = pattern.id;
  render();
}

function renderQuote({ price, previousClose, priceTime, market }) {
  page.marketName.textContent = MARKET_NAMES[state.market];
  page.marketSource.textContent = MARKET_SOURCES[state.market];
  page.price.textContent = formatPrice(price);
  if (previousClose === null) {
    page.change.textContent = '';
  } else {
    const { amount, percent, tone } = describeChange(price, previousClose);
    page.change.textContent = `${amount} (${percent}) วันนี้`;
    page.change.className = tone;
  }
  const status = market.isOpen ? 'ตลาดเปิดอยู่' : 'ตลาดปิด';
  const opening = market.opensAt === null ? '' : ` เปิดอีกที ${formatMoment(market.opensAt)}`;
  page.marketStatus.textContent = `${status}${opening} (ราคาเมื่อ ${formatMoment(priceTime)})`;
}

function renderChart(answer, pattern, marketName) {
  priceChart ??= createPriceChart(page.chart, (candle, previousCandle) => renderCandleValues(page.candleValues, candle, previousCandle));
  priceChart.show(answer, pattern, [state.market, answer.timeframe, state.chosenPatternId].join(' '));
  const label = TIMEFRAME_LABELS[answer.timeframe];
  page.chartName.textContent = `${marketName} · ${label} · Yahoo`;
  page.patternName.textContent = pattern ? `${PATTERN_NAMES[pattern.name]}: ${PHASE_WORDS[pattern.phase]}` : '';
  page.chart.setAttribute('aria-label', `กราฟแท่งเทียน${marketName} ${label}${pattern ? ` พบ${PATTERN_NAMES[pattern.name]}` : ''}`);
}

function showMarkets() {
  renderWatchlist(page.watchlist, state.autoAnswers, state.market, (market) => switchTo({ market }));
}

function renderTimeframes() {
  for (const button of page.timeframeButtons) {
    const { timeframe } = button.dataset;
    button.setAttribute('aria-pressed', timeframe === state.timeframe);
    const status = button.querySelector('span');
    const { text, tone } = describeTimeframe(timeframe);
    status.textContent = text;
    status.className = tone;
  }
}

/** The short state next to a timeframe, coloured when it has a direction. */
function describeTimeframe(timeframe) {
  // Right after a switch, the watchlist already knows this market.
  const answer = state.answer ?? state.autoAnswers[state.market];
  if (!answer) return { text: '…', tone: '' };
  if (timeframe === 'auto') return { text: `เลือก ${TIMEFRAME_LABELS[answer.picks[0].timeframe]}`, tone: '' };

  const pick = answer.picks.find((candidate) => candidate.timeframe === timeframe);
  return pick ? describePick(pick) : { text: 'ไม่มีราคา', tone: '' };
}

function renderAlertButton() {
  const isOn = areAlertsOn();
  page.alerts.setAttribute('aria-pressed', isOn);
  page.alerts.textContent = isOn ? 'แจ้งเตือน: เปิด' : 'แจ้งเตือน: ปิด';
}

function showMessage(text) {
  page.message.hidden = !text;
  page.message.textContent = text ?? '';
}
