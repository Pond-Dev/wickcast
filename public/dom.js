/**
 * Creates an element. Properties starting with "aria-" or "data-" become attributes, the rest are set directly.
 * Text children are inserted as text, never as HTML.
 */
export function element(tag, properties = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(properties)) {
    const isAttribute = name.startsWith('aria-') || name.startsWith('data-') || name === 'role';
    if (isAttribute) node.setAttribute(name, value);
    else node[name] = value;
  }
  node.append(...children.filter((child) => child !== null));
  return node;
}

/** Replaces what a container holds. New buttons would lose the keyboard focus, so it goes to the one in the same place. */
export function replaceKeepingFocus(container, children) {
  const focusedPosition = [...container.children].findIndex((child) => child.contains(document.activeElement));
  container.replaceChildren(...children);
  container.children[focusedPosition]?.querySelector('button')?.focus();
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Creates a drawing from SVG path strings. It is decoration only, so screen readers skip it. */
export function drawing(viewBox, className, ...paths) {
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  for (const path of paths) {
    const node = document.createElementNS(SVG_NAMESPACE, 'path');
    node.setAttribute('d', path);
    svg.append(node);
  }
  return svg;
}
