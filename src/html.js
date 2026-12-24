// Messages and notices arrive as raw HTML written by other people. Keep the
// structure, drop everything that can run, load or restyle.
const ALLOWED = new Set(['A', 'B', 'BLOCKQUOTE', 'BR', 'DIV', 'EM', 'H1', 'H2', 'H3', 'H4', 'HR', 'I', 'LI', 'OL', 'P', 'PRE', 'S', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TABLE', 'TBODY', 'TD', 'TH', 'THEAD', 'TR', 'U', 'UL']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'TEMPLATE', 'SVG', 'MATH', 'FORM', 'NOSCRIPT', 'TITLE', 'XML']);

export function safeUrl(url) {
  try {
    const u = new URL(String(url).trim(), location.origin);
    return /^(https?|mailto|tel):$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

function copy(from, to) {
  for (const n of from.childNodes) {
    if (n.nodeType === 3) linkify(n.data, to);
    else if (n.nodeType === 1) {
      const tag = n.tagName.toUpperCase();
      if (DROP.has(tag)) continue;
      if (!ALLOWED.has(tag)) {
        copy(n, to);
        continue;
      }
      const el = document.createElement(tag);
      if (tag === 'A') {
        const href = safeUrl(n.getAttribute('href'));
        if (!href) {
          copy(n, to);
          continue;
        }
        Object.assign(el, { href, target: '_blank', rel: 'noopener noreferrer' });
        el.textContent = n.textContent;
      } else copy(n, el);
      if (tag === 'TD' || tag === 'TH') for (const a of ['colspan', 'rowspan']) if (/^\d{1,2}$/.test(n.getAttribute(a))) el.setAttribute(a, n.getAttribute(a));
      to.append(el);
    }
  }
}

function linkify(text, to) {
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)]/g)) {
    to.append(text.slice(last, m.index));
    const a = document.createElement('a');
    Object.assign(a, { href: m[0], target: '_blank', rel: 'noopener noreferrer', textContent: m[0].replace(/^https?:\/\//, '') });
    to.append(a);
    last = m.index + m[0].length;
  }
  to.append(text.slice(last));
}

export function sanitize(html) {
  const frag = document.createDocumentFragment();
  // DOMParser documents are inert: nothing in them runs or loads.
  copy(new DOMParser().parseFromString(String(html), 'text/html').body, frag);
  return frag;
}
export const hasText = (html) => !!new DOMParser().parseFromString(String(html ?? ''), 'text/html').body.textContent.trim();
