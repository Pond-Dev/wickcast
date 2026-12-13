import { element, updateChildren } from './dom.js';
import { describeOpenPatterns } from './wording.js';

/** Lists the patterns that are open on this chart, and `onChoose` gets the one to look at. */
export function renderPatternList(container, { patterns, reading }, chosen, onChoose) {
  const rows = describeOpenPatterns(patterns, reading).map(({ title, text, tone }, position) => {
    const pattern = patterns[position];
    const properties = { type: 'button', className: 'open-pattern', 'aria-pressed': pattern === chosen, onclick: () => onChoose(pattern) };
    return element('li', {}, element('button', properties, element('span', { textContent: title }), element('span', { className: tone, textContent: text })));
  });
  updateChildren(container, rows);
}
