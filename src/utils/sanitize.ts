const ALLOWED_TAGS = new Set([
  'B', 'I', 'EM', 'STRONG', 'A', 'CODE', 'PRE', 'P', 'BR', 'UL', 'OL', 'LI',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'HR', 'TABLE', 'THEAD',
  'TBODY', 'TR', 'TH', 'TD', 'SPAN', 'DEL', 'SUP', 'SUB', 'DL', 'DT', 'DD',
  'DETAILS', 'SUMMARY',
]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  A: new Set(['href', 'title']),
  CODE: new Set(['class']),
  PRE: new Set(['class']),
  SPAN: new Set(['class']),
  OL: new Set(['start']),
};

function sanitizeNode(node: Element) {
  if (!ALLOWED_TAGS.has(node.tagName)) {
    node.replaceWith(...node.childNodes);
    return;
  }

  const allowed = ALLOWED_ATTRS[node.tagName];
  if (allowed) {
    for (const attr of Array.from(node.attributes)) {
      if (!allowed.has(attr.name)) {
        node.removeAttribute(attr.name);
      } else if (attr.name === 'href') {
        const val = attr.value.trim().toLowerCase();
        if (!val.startsWith('http://') && !val.startsWith('https://') && !val.startsWith('mailto:')) {
          node.removeAttribute(attr.name);
        }
      }
    }
  } else {
    for (const attr of Array.from(node.attributes)) {
      node.removeAttribute(attr.name);
    }
  }

  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 8) {
      child.remove();
    } else if (child.nodeType === 1) {
      sanitizeNode(child as Element);
    }
  }
}

export function sanitizeHtml(html: string): DocumentFragment {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const fragment = document.createDocumentFragment();

  for (const child of Array.from(doc.body.childNodes)) {
    if (child.nodeType === 8) {
      continue;
    } else if (child.nodeType === 1) {
      sanitizeNode(child as Element);
    }
    fragment.appendChild(child);
  }

  return fragment;
}
