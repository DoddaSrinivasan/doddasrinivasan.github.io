// Ports of Hugo's StripHTML, WordCount, ReadingTime and automatic summary, so the meta line,
// og:description and the feed read the same as they did when the site was built with Hugo.

const blockElements = new Set([
  'address', 'article', 'aside', 'blockquote', 'caption', 'dd', 'details', 'dialog', 'div', 'dl', 'dt',
  'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header',
  'hgroup', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'tbody', 'td',
  'tfoot', 'th', 'thead', 'tr', 'ul',
]);

export function stripHtml(html: string): string {
  let out = '';
  let wasSpace = false;
  let needsSpace = false;

  const writeSpace = (c: string) => {
    if (!wasSpace) {
      out += c;
      wasSpace = true;
    }
  };
  const writeText = (text: string) => {
    for (const word of text.split(/(\s)/)) {
      if (word === '') continue;
      if (/^\s$/.test(word)) {
        writeSpace(word === '\n' ? ' ' : word);
        continue;
      }
      if (needsSpace && !wasSpace && out.length > 0) out += ' ';
      out += word;
      wasSpace = false;
      needsSpace = false;
    }
  };

  const tag = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g;
  let last = 0;
  for (let match = tag.exec(html); match; match = tag.exec(html)) {
    writeText(html.slice(last, match.index));
    last = tag.lastIndex;
    const [, closing, rawName, selfClosing] = match;
    if (!rawName) continue;
    const name = rawName.toLowerCase();
    if ((!closing && name === 'br') || (closing && name === 'p')) {
      writeSpace('\n');
    } else if (!closing && (name === 'script' || name === 'style') && !selfClosing) {
      const end = html.indexOf(`</${name}`, last);
      last = end === -1 ? html.length : end;
      tag.lastIndex = last;
    } else if (blockElements.has(name)) {
      needsSpace = true;
    }
  }
  writeText(html.slice(last));
  return out;
}

export function readingMinutes(html: string): number {
  const words = stripHtml(html).split(/\s+/).filter(Boolean).length;
  return Math.ceil(words / 212);
}

const summaryWords = 70;

export function summaryHtml(html: string): string {
  let count = 0;
  let from = 0;
  for (;;) {
    const close = html.indexOf('</p>', from);
    if (close === -1) return html;
    count += html
      .slice(from, close)
      .split(/\s+/)
      .filter((word) => word && word !== '>' && !/^<\/?[A-Za-z]+>?$/.test(word) && !/^[A-Za-z]+=["']/.test(word)).length;
    if (count >= summaryWords) return html.slice(0, close + 4);
    from = close + 4;
  }
}

const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
    if (body[0] === '#') {
      const code = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return String.fromCodePoint(code);
    }
    return named[body.toLowerCase()] ?? entity;
  });
}

export function plainSummary(html: string): string {
  return decodeEntities(stripHtml(summaryHtml(html))).trim();
}
