import { element, updateChildren } from './dom.js';
import { describeVerdict } from './wording.js';

/** Shows whether this is the moment to enter, the prices for it, and how far the pattern has come. */
export function renderVerdict(container, answer) {
  const { tone, word, outlook, action, reason, prices, steps } = describeVerdict(answer);
  const contents = [element('h2', { className: 'verdict-word', textContent: word })];
  if (outlook) contents.push(element('p', { textContent: outlook }));
  if (prices.length > 0) contents.push(element('dl', { className: 'entry-prices' }, ...prices.map(renderPrice)));
  if (steps.length > 0) {
    contents.push(element('ol', { className: 'steps', 'aria-label': 'Pattern ไปถึงขั้นไหนแล้ว' }, ...steps.map(renderStep)));
  }
  contents.push(element('p', { className: 'advice' }, element('strong', { textContent: action }), ` ${reason}`));

  container.className = `verdict ${tone}`;
  updateChildren(container, contents);
}

const renderPrice = ({ label, value }) => element('div', {}, element('dt', { textContent: label }), element('dd', { textContent: value }));

function renderStep({ label, isReached, isCurrent }) {
  const item = element('li', { className: isReached ? 'reached' : '', textContent: label });
  if (isCurrent) item.setAttribute('aria-current', 'step');
  return item;
}
