// -----------------------------------------------------------------------------
// A small XML reader for the answers of the Ruckus AJAX API.
//
// The controller answers `<ajax-response><response ...><apstamgr-stat><ap
// mac="..." .../>...` : elements and attributes, no mixed content worth
// keeping. This reader builds a tree of { name, attrs, children } and ignores
// text, comments, the XML declaration and the DOCTYPE. It never resolves an
// external entity (there is no DTD processing at all), so a hostile answer
// cannot make it read a file or the network.
//
// No dependency: the image stays small, and the parser fits the 256 MB sandbox.
// -----------------------------------------------------------------------------

/** @typedef {{ name: string, attrs: Record<string, string>, children: XmlElement[] }} XmlElement */

export class XmlError extends Error {
  constructor(message) {
    super(message);
    this.name = 'XmlError';
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decode the five predefined entities and the numeric character references. */
export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, body) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return ENTITIES[body] ?? match;
  });
}

/** Escape a value for an XML attribute written between single or double quotes. */
export function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const ATTR = /([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g;

function parseAttrs(source) {
  const attrs = {};
  for (const match of source.matchAll(ATTR)) {
    attrs[match[1]] = decodeEntities(match[3] ?? match[4] ?? '');
  }
  return attrs;
}

/**
 * Parse an XML document into its root element.
 * @param {string} text
 * @returns {XmlElement}
 */
export function parseXml(text) {
  if (typeof text !== 'string') {
    throw new XmlError('not a text answer');
  }
  const root = { name: '#document', attrs: {}, children: [] };
  const stack = [root];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf('<', index);
    if (open < 0) break;
    if (text.startsWith('<!--', open)) {
      const end = text.indexOf('-->', open + 4);
      if (end < 0) throw new XmlError('unterminated comment');
      index = end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', open)) {
      const end = text.indexOf(']]>', open + 9);
      if (end < 0) throw new XmlError('unterminated CDATA section');
      index = end + 3;
      continue;
    }
    if (text.startsWith('<?', open) || text.startsWith('<!', open)) {
      const end = text.indexOf('>', open + 2);
      if (end < 0) throw new XmlError('unterminated declaration');
      index = end + 1;
      continue;
    }
    // The end of the tag: the first '>' outside a quoted attribute value.
    let end = open + 1;
    let quote = null;
    for (; end < text.length; end += 1) {
      const char = text[end];
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '>') {
        break;
      }
    }
    if (end >= text.length) throw new XmlError('unterminated tag');
    const body = text.slice(open + 1, end);
    index = end + 1;
    if (body.startsWith('/')) {
      const name = body.slice(1).trim();
      const current = stack.pop();
      if (!current || current === root || current.name !== name) {
        throw new XmlError(`unexpected closing tag ${name}`);
      }
      continue;
    }
    const selfClosing = body.endsWith('/');
    const inner = selfClosing ? body.slice(0, -1) : body;
    const nameMatch = inner.match(/^([^\s/>]+)/);
    if (!nameMatch) throw new XmlError('tag without a name');
    const element = {
      name: nameMatch[1],
      attrs: parseAttrs(inner.slice(nameMatch[1].length)),
      children: [],
    };
    stack[stack.length - 1].children.push(element);
    if (!selfClosing) stack.push(element);
  }
  if (stack.length !== 1) {
    throw new XmlError(`unclosed tag ${stack[stack.length - 1].name}`);
  }
  if (root.children.length !== 1) {
    throw new XmlError('no single root element');
  }
  return root.children[0];
}

/**
 * Every descendant element with this name, in document order.
 * @param {XmlElement} element
 * @param {string} name
 * @returns {XmlElement[]}
 */
export function findAll(element, name) {
  const found = [];
  const walk = (node) => {
    for (const child of node.children) {
      if (child.name === name) found.push(child);
      walk(child);
    }
  };
  walk(element);
  return found;
}

/**
 * The first descendant element with this name, or null.
 * @param {XmlElement} element
 * @param {string} name
 */
export function findFirst(element, name) {
  for (const child of element.children) {
    if (child.name === name) return child;
    const deeper = findFirst(child, name);
    if (deeper) return deeper;
  }
  return null;
}
