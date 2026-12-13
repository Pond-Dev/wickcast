import { alertAboutChanges, areAlertsOn, toggleAlerts } from './alerts.js';
import { createPriceChart } from './chart.js';
import { MARKET_NAMES, TIMEFRAME_LABELS, formatMoment, formatPrice } from './format.js';
import { renderGallery } from './gallery.js';
import { renderPanel } from './panel.js';
import { PHASE_WORDS, describeTest, describeVerdict } from './wording.js';

const REFRESH_MS = 60_000;
const ARROWS = { 1: '▲', '-1': '▼', 0: '' };

const page = {
  price: document.getElementById('price'),
  marketStatus: document.getElementById('market-status'),
  alerts: document.getElementById('alerts'),
  message: document.getElementById('message'),
  content: document.getElementById('content'),
  chart: document.getElementById('chart'),
  legend: document.getElementById('legend'),
  testNote: document.getElementById('test-note'),
  panel: document.getElementById('panel'),
  gallery: document.getElementById('gallery'),
  marketButtons: [...document.querySelectorAll('[data-market]')],
  timeframeButtons: [...document.querySelectorAll('[data-timeframe]')],
};

/** `answer` is null until the first one for this market and timeframe has arrived. */
const state = { ...readAddress(), answer: null, chosenPatternId: null };
let priceChart = null;

for (const button of page.marketButtons) {
  button.addEventListener('click', () => switchTo({ market: button.dataset.market }));
}
for (const button of page.timeframeButtons) {
  button.addEventListener('click', () => switchTo({ timeframe: button.dataset.timeframe }));
}
page.alerts.addEventListener('click', async () => {
  const problem = await toggleAlerts();
  renderAlertButton();
  showMessage(problem);
  if (areAlertsOn()) checkForAlerts();
});
window.addEventListener('hashchange', () => switchTo(readAddress()));

renderAlertButton();
renderButtons();
showMessage('Loading prices…');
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
  clearQuote();
  renderButtons();
  loadAnswer();
}

function refresh() {
  loadAnswer();
  if (areAlertsOn()) checkForAlerts();
}

async function loadAnswer() {
  const { market, timeframe } = state;
  page.content.setAttribute('aria-busy', state.answer === null);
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
    showMessage(`${problem} Still showing the last answer.`);
  } else {
    // What is on screen belongs to the previous market or timeframe.
    page.content.hidden = true;
    showMessage(problem);
  }
}

async function fetchForecast(market, timeframe) {
  let response;
  try {
    response = await fetch(`/api/forecast?market=${market}&timeframe=${timeframe}`);
  } catch {
    throw new Error('Could not reach the Wickcast server. Is it still running?');
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

/** Looks at both markets on every Auto timeframe, whatever is on screen. A failed look is simply tried again later. */
async function checkForAlerts() {
  for (const market of Object.keys(MARKET_NAMES)) {
    const answer = await fetchForecast(market, 'auto').catch(() => null);
    if (answer) alertAboutChanges(market, answer.picks);
  }
}

function render() {
  const { answer, market } = state;
  const pattern = answer.patterns.find(({ id }) => id === state.chosenPatternId) ?? answer.patterns[answer.leadIndex] ?? null;
  const marketName = MARKET_NAMES[market];
  page.content.hidden = false;
  page.content.setAttribute('aria-busy', false);

  renderButtons();
  renderQuote(answer);
  renderPanel(page.panel, { answer, pattern, marketName, now: Date.now() / 1000 });
  renderGallery(page.gallery, answer.patterns, pattern, choosePattern);
  renderChart(answer, pattern, marketName);
  page.testNote.textContent = describeTest(answer.tested);
  document.title = `${marketName} ${formatPrice(answer.price)} · ${describeVerdict(answer).word} · Wickcast`;
}

function choosePattern(pattern) {
  state.chosenPatternId = pattern.id;
  render();
}

function renderQuote({ price, priceTime, market }) {
  page.price.textContent = formatPrice(price);
  const status = market.isOpen ? 'Market open' : 'Market closed';
  const opening = market.opensAt === null ? '' : `, opens ${formatMoment(market.opensAt)}`;
  page.marketStatus.textContent = `${status}${opening}. Price from ${formatMoment(priceTime)}.`;
}

function clearQuote() {
  page.price.textContent = '…';
  page.marketStatus.textContent = '';
}

function renderChart(answer, pattern, marketName) {
  // Created late, because the library measures its container and that is hidden until now.
  priceChart ??= createPriceChart(page.chart);
  priceChart.show(answer, pattern, [state.market, answer.timeframe, pattern?.id].join(' '));
  const label = TIMEFRAME_LABELS[answer.timeframe];
  page.chart.setAttribute('aria-label', `${marketName} ${label} candles${pattern ? ` with ${pattern.name}` : ''}`);
  page.legend.textContent = pattern?.range
    ? 'Blue: the pattern. Shaded: where price went in the middle 60% of past cases, with the middle case dashed.'
    : pattern
      ? 'Blue: the pattern.'
      : '';
}

function renderButtons() {
  for (const button of page.marketButtons) {
    button.setAttribute('aria-pressed', button.dataset.market === state.market);
  }
  for (const button of page.timeframeButtons) {
    const { timeframe } = button.dataset;
    button.setAttribute('aria-pressed', timeframe === state.timeframe);
    button.querySelector('span').textContent = timeframeStatus(timeframe);
  }
}

function timeframeStatus(timeframe) {
  const { answer } = state;
  if (timeframe === '15m') return 'Not tested';
  if (!answer) return '…';
  if (timeframe === 'auto') return `Picks ${TIMEFRAME_LABELS[answer.picks[0].timeframe]}`;

  const pick = answer.picks.find((candidate) => candidate.timeframe === timeframe);
  if (!pick) return 'No prices';
  if (pick.hasConflict) return 'Not clear';
  return `${ARROWS[pick.direction]} ${PHASE_WORDS[pick.phase]}`.trim();
}

function renderAlertButton() {
  const isOn = areAlertsOn();
  page.alerts.setAttribute('aria-pressed', isOn);
  page.alerts.textContent = isOn ? 'Alerts on' : 'Alerts off';
}

function showMessage(text) {
  page.message.hidden = !text;
  page.message.textContent = text ?? '';
}
