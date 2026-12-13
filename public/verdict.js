import { element, updateChildren } from './dom.js';
import { describeVerdict } from './wording.js';

/** Shows whether this is the moment to enter, and what to wait for until then. */
export function renderVerdict(container, answer) {
  const { tone, word, advice } = describeVerdict(answer);
  container.className = `verdict ${tone}`;
  updateChildren(container, [element('h2', { textContent: word }), element('p', { textContent: advice })]);
}
