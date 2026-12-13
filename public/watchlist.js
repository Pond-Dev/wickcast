import { element, replaceKeepingFocus } from './dom.js';
import { MARKET_NAMES, TIMEFRAME_LABELS, formatPrice } from './format.js';
import { describeChange, describePick } from './wording.js';

const COINS = { gold: 'Au', bitcoin: '₿' };

/**
 * Shows one row per market: its price, today's change and the Auto answer.
 * `answers` holds the last Auto answer by market, null when it could not be loaded.
 */
export function renderWatchlist(container, answers, selectedMarket, onChoose) {
  const rows = Object.keys(MARKET_NAMES).map((market) => {
    const button = element(
      'button',
      { type: 'button', className: 'market', 'aria-pressed': market === selectedMarket, onclick: () => onChoose(market) },
      element('span', { className: `coin ${market}`, 'aria-hidden': true, textContent: COINS[market] }),
      element('strong', { textContent: MARKET_NAMES[market] }),
      ...renderNumbers(answers[market]),
    );
    return element('li', {}, button);
  });
  replaceKeepingFocus(container, rows);
}

function renderNumbers(answer) {
  if (answer === undefined) return [element('span', { className: 'no-numbers', textContent: 'กำลังโหลด…' })];
  if (answer === null) return [element('span', { className: 'no-numbers', textContent: 'ไม่มีราคา' })];

  const { price, previousClose, picks } = answer;
  const change = previousClose === null ? { percent: '–', tone: 'unclear' } : describeChange(price, previousClose);
  const call = describePick(picks[0]);
  return [
    element('span', { textContent: formatPrice(price) }),
    element('span', { className: change.tone, textContent: change.percent }),
    element('span', { className: call.tone, textContent: `${TIMEFRAME_LABELS[picks[0].timeframe]} ${call.text}` }),
  ];
}
