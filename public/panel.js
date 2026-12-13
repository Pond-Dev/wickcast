import { drawing, element } from './dom.js';
import { formatPercent } from './format.js';
import { PHASE_WORDS, describeChecks, describeEvidence, describeLevels, describePhase, describeVerdict } from './wording.js';

const ARROWS = {
  1: 'M9 39 39 9M17 9h22v22',
  '-1': 'M9 9l30 30M39 17v22H17',
  0: 'M6 24h36M14 15l-9 9 9 9M34 15l9 9-9 9',
};
const TONES = { 1: 'up', '-1': 'down', 0: 'unclear' };
const STEPS = ['forming', 'waiting', 'confirming', 'confirmed'];
const CHECK_MARKS = {
  done: { path: 'M3 9.5 7.5 14 15 4.5', label: 'Yes' },
  open: { path: 'M9 2a7 7 0 1 1-.1 0M9 5.5v4l3 1.5', label: 'Not yet' },
  failed: { path: 'M4 4l10 10M14 4 4 14', label: 'No' },
  unknown: { path: 'M4 9h10', label: 'Unknown' },
};

/** Fills the side panel: the answer, then the chosen pattern with its levels, record and checklist. */
export function renderPanel(container, { answer, pattern, marketName, now }) {
  const sections = [renderVerdict(answer)];
  if (pattern) {
    const checks = describeChecks(pattern, answer);
    sections.push(renderPattern(pattern, answer, now), renderEvidence(describeEvidence(pattern, answer, marketName)));
    if (checks.length > 0) sections.push(renderChecks(checks));
  }
  container.replaceChildren(...sections);
}

function renderVerdict(answer) {
  const { period, word, action, reason } = describeVerdict(answer);
  const { direction, phase } = answer.reading;
  const arrow = phase === 'none' ? null : drawing('0 0 48 48', 'arrow', ARROWS[direction]);
  return element(
    'section',
    { className: `verdict ${TONES[direction]}`, 'aria-label': 'Answer' },
    element('p', { textContent: period }),
    element('p', { className: 'verdict-word' }, word, arrow),
    element('p', { className: 'verdict-action', textContent: action }),
    element('p', { textContent: reason }),
  );
}

function renderPattern(pattern, answer, now) {
  const isLead = answer.patterns[answer.leadIndex] === pattern;
  const levels = describeLevels(pattern, answer, now).map(([label, value]) =>
    element('div', {}, element('dt', { textContent: label }), element('dd', { textContent: value })),
  );
  const section = element(
    'section',
    { 'aria-label': 'Pattern' },
    element('h2', {}, pattern.name, drawing('0 0 48 48', `arrow ${TONES[pattern.direction]}`, ARROWS[pattern.direction])),
    renderSteps(pattern),
  );
  // The verdict above already says this about the leading pattern.
  if (!isLead) section.append(element('p', { className: 'note', textContent: describePhase(pattern).reason }));
  if (pattern.isCrossing) {
    section.append(element('p', { className: 'crossing', textContent: 'Price is past the line right now, but the candle has not closed.' }));
  }
  section.append(element('dl', {}, ...levels));
  return section;
}

/** How far the pattern has come. Staircases have no steps, as there is no breakout to wait for. */
function renderSteps({ phase, candlesHeld }) {
  if (phase === 'trend') return null;
  const steps = phase === 'late' ? [...STEPS.slice(0, -1), 'late'] : STEPS;
  const current = steps.indexOf(phase);
  const items = steps.map((step, position) => {
    const progress = step === 'confirming' && position === current ? ` ${candlesHeld}/2` : '';
    const item = element('li', { className: position <= current ? 'reached' : '', textContent: PHASE_WORDS[step] + progress });
    if (position === current) item.setAttribute('aria-current', 'step');
    return item;
  });
  return element('ol', { className: 'steps' }, ...items);
}

function renderEvidence({ title, bars, notes }) {
  const rows = bars.map(({ label, share, tone }) => {
    const fill = element('span', { className: `bar-fill ${tone}` });
    fill.style.width = formatPercent(share);
    return element(
      'li',
      {},
      element('span', { textContent: label }),
      element('span', { className: 'bar' }, fill),
      element('span', { className: 'bar-value', textContent: formatPercent(share) }),
    );
  });
  return element(
    'section',
    { 'aria-label': 'Evidence' },
    element('h2', { textContent: title }),
    rows.length > 0 ? element('ul', { className: 'bars' }, ...rows) : null,
    ...notes.map((note) => element('p', { className: 'note', textContent: note })),
  );
}

function renderChecks(checks) {
  const items = checks.map(({ state, text }) => {
    const { path, label } = CHECK_MARKS[state];
    const mark = drawing('0 0 18 18', `check ${state}`, path);
    const spokenMark = element('span', { className: 'hidden', textContent: `${label}: ` });
    return element('li', {}, mark, spokenMark, text);
  });
  const heading = element('h2', { textContent: 'Checklist' });
  return element('section', { 'aria-label': 'Checklist' }, heading, element('ul', { className: 'checks' }, ...items));
}
