import { drawing, element } from './dom.js';
import { PHASE_WORDS } from './wording.js';

/** The 11 patterns in the order of the source article. `price` is the shape, `lines` its boundaries. */
const PATTERNS = [
  { id: 'staircase', name: 'Staircase', price: 'M4 36 18 22l8 7 16-15 8 7L72 4', lines: '' },
  { id: 'ascending-triangle', name: 'Ascending triangle', price: 'M4 36 18 8l12 20L42 8l10 11L62 8l12-6', lines: 'M10 8h56M22 33l42-23' },
  { id: 'descending-triangle', name: 'Descending triangle', price: 'M4 4l14 28 12-20 12 20 10-11 10 11 12 6', lines: 'M10 32h56M22 7l42 23' },
  { id: 'symmetrical-triangle', name: 'Symmetrical triangle', price: 'M4 20 14 5l13 30 13-24 12 17 10-10 12 2', lines: 'M12 4l60 15M24 36l48-14' },
  { id: 'flag', name: 'Flag', price: 'M6 38 24 5l8 13 8-8 8 14 8-8L74 2', lines: 'M22 3l38 15M28 17l26 11' },
  { id: 'wedge', name: 'Wedge', price: 'M4 36l12-22 10 14L38 9l10 10L58 5l16 25', lines: 'M12 15 64 3M20 32 64 8' },
  { id: 'double-top', name: 'Double top', price: 'M4 38 22 6l16 20L54 6l20 32', lines: 'M14 26h56' },
  { id: 'double-bottom', name: 'Double bottom', price: 'M4 2l18 32 16-20 16 20L74 2', lines: 'M14 14h56' },
  { id: 'head-and-shoulders', name: 'Head and shoulders', price: 'M4 38l12-21 10 11L40 4l14 24 10-11 12 21', lines: 'M10 28h64' },
  { id: 'rounded', name: 'Rounded top or bottom', price: 'M6 36C18 0 62 0 74 36', lines: 'M4 36h72' },
  { id: 'cup-and-handle', name: 'Cup and handle', price: 'M4 8c6 34 42 34 48 0l9 10 9-8 6-8', lines: 'M4 8h70' },
];

/** Shows all 11 patterns. Those on the chart can be clicked, and `onChoose` gets the one to look at. */
export function renderGallery(container, openPatterns, chosen, onChoose) {
  const focusedPosition = [...container.children].findIndex((item) => item.contains(document.activeElement));
  container.replaceChildren(
    ...PATTERNS.map(({ id, name, price, lines }) => {
      const matches = openPatterns.filter(({ pattern }) => pattern === id);
      const picture = drawing('0 0 80 40', 'glyph', lines, price);
      if (matches.length === 0) return element('li', {}, element('div', { className: 'tile' }, picture, name));

      const chosenPosition = matches.indexOf(chosen);
      const shown = matches[Math.max(0, chosenPosition)];
      // Clicking again moves on to the next pattern of the same kind.
      const next = matches[(chosenPosition + 1) % matches.length];
      const tile = element(
        'button',
        { className: 'tile found', type: 'button', 'aria-pressed': chosenPosition >= 0, onclick: () => onChoose(next) },
        picture,
        shown.name,
        element('span', { className: 'tile-phase', textContent: tileStatus(matches, shown) }),
      );
      return element('li', {}, tile);
    }),
  );
  // The tiles are new, so keyboard users would lose their place.
  container.children[focusedPosition]?.querySelector('button')?.focus();
}

function tileStatus(matches, shown) {
  const phase = PHASE_WORDS[shown.phase];
  return matches.length > 1 ? `${phase} · ${matches.indexOf(shown) + 1} of ${matches.length}` : phase;
}
