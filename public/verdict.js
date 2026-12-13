import { element, updateChildren } from './dom.js';
import { TONES, describeVerdict } from './wording.js';

/** Shows the answer: the direction, the price that decides, and how far the pattern has come. */
export function renderVerdict(container, answer) {
  const { period, word, action, reason, keyPrice, steps } = describeVerdict(answer);
  const contents = [
    element('p', { className: 'period', textContent: period }),
    element('h2', { className: 'verdict-word', textContent: word }),
  ];
  if (keyPrice) {
    contents.push(element('p', { className: 'key-price' }, keyPrice.label, element('strong', { textContent: keyPrice.value })));
  }
  if (steps.length > 0) {
    contents.push(element('ol', { className: 'steps', 'aria-label': 'รูปแบบไปถึงขั้นไหนแล้ว' }, ...steps.map(renderStep)));
  }
  contents.push(element('p', { className: 'advice' }, element('strong', { textContent: action }), ` ${reason}`));

  container.className = `verdict ${TONES[answer.reading.direction]}`;
  updateChildren(container, contents);
}

function renderStep({ label, isReached, isCurrent }) {
  const item = element('li', { className: isReached ? 'reached' : '', textContent: label });
  if (isCurrent) item.setAttribute('aria-current', 'step');
  return item;
}
