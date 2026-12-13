import { alertAboutChanges, areAlertsOn, toggleAlerts } from './alerts.js';
import { createPriceChart } from './chart.js';
import { renderDetails, renderLevels } from './details.js';
import { MARKET_NAMES, TIMEFRAME_LABELS, formatPrice } from './format.js';
import { renderCandleValues } from './legend.js';
import { renderPatternList } from './pattern-list.js';
import { canPlaySound } from './sound.js';
import { renderVerdict } from './verdict.js';
import { renderWatchlist } from './watchlist.js';
import { PHASE_WORDS, describeMarketStatus, describePick, describeTest, describeVerdict, patternTitle } from './wording.js';

const REFRESH_MS = 60_000;

const page = {
  alerts: document.getElementById('alerts'),
  soundHint: document.getElementById('sound-hint'),
  message: document.getElementById('message'),
  chart: document.getElementById('chart'),
  chartName: document.getElementById('chart-name'),
  candleValues: { prices: document.getElementById('candle-prices'), volume: document.getElementById('candle-volume') },
  patternName: document.getElementById('pattern-name'),
  testNote: document.getElementById('test-note'),
  watchlist: document.getElementById('watchlist'),
  marketStatus: document.getElementById('market-status'),
  verdict: document.getElementById('verdict'),
  pattern: document.getElementById('pattern'),
  patternList: document.getElementById('pattern-list'),
  levels: document.getElementById('levels'),
  detailsTitle: document.getElementById('details-title'),
  details: document.getElementById('details-content'),
  detailsPopup: document.getElementById('details'),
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
  renderAlerts();
  showMessage(problem);
  // The first look only remembers the state of things, so take it now and not a minute from now.
  if (areAlertsOn()) loadWatchlist();
});
// Any click allows sound, so the hint can go.
document.addEventListener('click', renderAlerts);
window.addEventListener('hashchange', () => switchTo(readAddress()));

renderAlerts();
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
    if (answer && areAlertsOn()) {
      alertAboutChanges(market, answer.picks, shownTimeframeOf(market, answer.picks), (timeframe) => openChart(market, timeframe));
    }
  }
}

/** The timeframe of this market that is on screen, or null when the other market is. Auto shows its best pick. */
function shownTimeframeOf(market, picks) {
  if (market !== state.market) return null;
  return state.timeframe === 'auto' ? picks[0].timeframe : state.timeframe;
}

/** Shows a chart that an alert is about, with nothing in front of it. */
function openChart(market, timeframe) {
  page.detailsPopup.hidePopover();
  switchTo({ market, timeframe });
}

function render() {
  const { answer, market } = state;
  const pattern = answer.patterns.find(({ id }) => id === state.chosenPatternId) ?? answer.patterns[answer.leadIndex] ?? null;
  const marketName = MARKET_NAMES[market];
  document.body.dataset.answer = 'current';

  renderTimeframes();
  renderChart(answer, pattern, marketName);
  page.marketStatus.textContent = describeMarketStatus(answer);
  renderVerdict(page.verdict, answer);
  page.pattern.hidden = pattern === null;
  if (pattern) {
    renderPatternList(page.patternList, answer, pattern, choosePattern);
    renderLevels(page.levels, pattern, answer, Date.now() / 1000);
    page.detailsTitle.textContent = patternTitle(pattern.name);
    renderDetails(page.details, { answer, pattern, market });
  }
  page.testNote.textContent = describeTest(answer.tested);
  document.title = `${marketName} ${formatPrice(answer.price)}: ${describeVerdict(answer).word} | Wickcast`;
}

function choosePattern(pattern) {
  state.chosenPatternId = pattern.id;
  render();
}

function renderChart(answer, pattern, marketName) {
  priceChart ??= createPriceChart(page.chart, (candle, previousCandle) => renderCandleValues(page.candleValues, candle, previousCandle));
  priceChart.show(answer, pattern, `${state.market} ${answer.timeframe}`);
  const label = TIMEFRAME_LABELS[answer.timeframe];
  page.chartName.textContent = `${marketName} · ${label} · Yahoo`;
  page.patternName.textContent = pattern ? `${patternTitle(pattern.name)}: ${PHASE_WORDS[pattern.phase]}` : '';
  page.chart.setAttribute('aria-label', `กราฟแท่งเทียน${marketName} ${label}${pattern ? ` พบ ${patternTitle(pattern.name)}` : ''}`);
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

function renderAlerts() {
  const isOn = areAlertsOn();
  page.alerts.setAttribute('aria-pressed', isOn);
  page.alerts.textContent = isOn ? 'แจ้งเตือน: เปิด' : 'แจ้งเตือน: ปิด';
  page.soundHint.hidden = !isOn || canPlaySound();
}

function showMessage(text) {
  page.message.hidden = !text;
  page.message.textContent = text ?? '';
}
