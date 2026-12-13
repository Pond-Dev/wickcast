import { drawing, element, updateChildren } from './dom.js';
import { formatPercent } from './format.js';
import { PATTERN_NAMES, describeChecks, describeEvidence, describeLevels, describePhase } from './wording.js';

const CHECK_MARKS = {
  done: { path: 'M3 9.5 7.5 14 15 4.5', label: 'ใช่' },
  open: { path: 'M9 2a7 7 0 1 1-.1 0M9 5.5v4l3 1.5', label: 'ยัง' },
  failed: { path: 'M4 4l10 10M14 4 4 14', label: 'ไม่' },
  unknown: { path: 'M4 9h10', label: 'ไม่รู้' },
};

/** Shows everything about the chosen pattern: its levels, its record and the checklist. */
export function renderDetails(container, { answer, pattern, marketName, now }) {
  if (!pattern) {
    updateChildren(container, []);
    return;
  }
  const checks = describeChecks(pattern, answer);
  const sections = [renderLevels(pattern, answer, now), renderEvidence(describeEvidence(pattern, answer, marketName))];
  if (checks.length > 0) sections.push(renderChecks(checks));
  updateChildren(container, sections);
}

function renderLevels(pattern, answer, now) {
  const isLead = answer.patterns[answer.leadIndex] === pattern;
  const { action, reason } = describePhase(pattern);
  const rows = describeLevels(pattern, answer, now).map(([label, value]) =>
    element('div', {}, element('dt', { textContent: label }), element('dd', { textContent: value })),
  );
  return element(
    'section',
    {},
    element('h2', { textContent: PATTERN_NAMES[pattern.name] }),
    // Articles about patterns, the source of these included, use the English name.
    element('p', { className: 'note', textContent: pattern.name }),
    // The answer above already says this about the leading pattern.
    isLead ? null : element('p', { textContent: `${action} ${reason}` }),
    pattern.isCrossing ? element('p', { className: 'crossing', textContent: 'ตอนนี้ราคาเลยเส้นแล้ว แต่แท่งเทียนยังไม่ปิด' }) : null,
    element('dl', {}, ...rows),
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
    const mark = drawing('0 0 18 18', `check ${state}`, path);
    const spokenMark = element('span', { className: 'hidden', textContent: `${label}: ` });
    return element('li', {}, mark, spokenMark, text);
  });
  return element('section', {}, element('h2', { textContent: 'รายการตรวจ' }), element('ul', { className: 'checks' }, ...items));
}
