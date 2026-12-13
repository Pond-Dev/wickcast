import { drawing, element, updateChildren } from './dom.js';
import { MARKET_NAMES, MARKET_SOURCES, formatPercent } from './format.js';
import { PATTERN_GUIDE, SKETCH_HEIGHT, SKETCH_WIDTH } from './pattern-guide.js';
import { describeChecks, describeEvidence, describeExtraLevels, describeLevels } from './wording.js';

const CHECK_MARKS = {
  done: { path: 'M3 9.5 7.5 14 15 4.5', label: 'ใช่' },
  open: { path: 'M9 2a7 7 0 1 1-.1 0M9 5.5v4l3 1.5', label: 'ยัง' },
  failed: { path: 'M4 4l10 10M14 4 4 14', label: 'ไม่' },
  unknown: { path: 'M4 9h10', label: 'ไม่รู้' },
};

/** Shows the prices of the chosen pattern, and how such calls did in the past. */
export function renderLevels(container, pattern, answer, now) {
  updateChildren(container, describeLevels(pattern, answer, now).map(renderRow));
}

/** Shows what the chosen pattern is, its evidence, the checklist and where the prices come from. */
export function renderDetails(container, { answer, pattern, market }) {
  const sections = [renderGuide(PATTERN_GUIDE[pattern.name]), renderEvidence(describeEvidence(pattern, answer, MARKET_NAMES[market]))];
  const checks = describeChecks(pattern, answer);
  if (checks.length > 0) sections.push(renderChecks(checks));
  sections.push(renderExtras(describeExtraLevels(pattern), MARKET_SOURCES[market]));
  updateChildren(container, sections);
}

const renderRow = ([label, value]) => element('div', {}, element('dt', { textContent: label }), element('dd', { textContent: value }));

function renderGuide({ sketch, shape, meaning }) {
  return element(
    'section',
    {},
    renderSketch(sketch),
    element('p', { textContent: shape }),
    element('p', { textContent: meaning }),
    element('p', { className: 'note', textContent: 'เส้นประในรูปคือทางที่ตำราคาดไว้' }),
  );
}

function renderSketch({ price, lines, moves }) {
  const pathThrough = (points) => `M${points.map(([x, y]) => `${x} ${SKETCH_HEIGHT - y}`).join('L')}`;
  const isRising = (points) => points.at(-1)[1] > points[0][1];
  return drawing(
    `0 0 ${SKETCH_WIDTH} ${SKETCH_HEIGHT}`,
    'sketch',
    ...lines.map((line) => ({ path: pathThrough(line), className: 'line' })),
    { path: pathThrough(price) },
    ...moves.map((move) => ({ path: pathThrough(move), className: isRising(move) ? 'up' : 'down' })),
  );
}

function renderExtras(rows, source) {
  return element(
    'section',
    {},
    rows.length > 0 ? element('dl', {}, ...rows.map(renderRow)) : null,
    element('p', { className: 'note', textContent: `ราคา: ${source}` }),
  );
}

function renderEvidence({ title, bars, notes }) {
  const rows = bars.map(({ label, share, tone }) => {
    const fill = element('span', { className: `bar ${tone}` });
    fill.style.width = formatPercent(share);
    return element('li', {}, element('span', { textContent: label }), fill, element('strong', { textContent: formatPercent(share) }));
  });
  return element(
    'section',
    {},
    element('h2', { textContent: title }),
    rows.length > 0 ? element('ul', { className: 'bars' }, ...rows) : null,
    ...notes.map((note) => element('p', { className: 'note', textContent: note })),
  );
}

function renderChecks(checks) {
  const items = checks.map(({ state, text }) => {
    const { path, label } = CHECK_MARKS[state];
    const mark = drawing('0 0 18 18', `check ${state}`, { path });
    const spokenMark = element('span', { className: 'hidden', textContent: `${label}: ` });
    return element('li', {}, mark, spokenMark, text);
  });
  return element('section', {}, element('h2', { textContent: 'รายการตรวจ' }), element('ul', { className: 'checks' }, ...items));
}
