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

/**
 * Makes a container look like the given children, and changes only what is different.
 * Elements stay where they are, so an update cannot flicker, close a tooltip or lose the keyboard focus.
 */
export function updateChildren(container, children) {
  children.forEach((child, position) => {
    const current = container.childNodes[position];
    if (!current) container.append(child);
    else if (current.nodeName === child.nodeName) updateNode(current, child);
    else current.replaceWith(child);
  });
  while (container.childNodes.length > children.length) container.lastChild.remove();
}

function updateNode(current, wanted) {
  if (current.nodeType === Node.TEXT_NODE) {
    if (current.data !== wanted.data) current.data = wanted.data;
    return;
  }
  updateAttributes(current, wanted);
  // A click handler is not an attribute.
  current.onclick = wanted.onclick;
  updateChildren(current, [...wanted.childNodes]);
}

function updateAttributes(current, wanted) {
  for (const { name } of [...current.attributes]) {
    if (!wanted.hasAttribute(name)) current.removeAttribute(name);
  }
  for (const { name, value } of wanted.attributes) {
    if (current.getAttribute(name) !== value) current.setAttribute(name, value);
  }
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** Creates a drawing from SVG paths, each with its own class. It is decoration only, so screen readers skip it. */
export function drawing(viewBox, className, ...strokes) {
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  for (const { path, className: strokeClass = '' } of strokes) {
    const node = document.createElementNS(SVG_NAMESPACE, 'path');
    node.setAttribute('d', path);
    node.setAttribute('class', strokeClass);
    svg.append(node);
  }
  return svg;
}
