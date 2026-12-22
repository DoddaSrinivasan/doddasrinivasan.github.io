const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => entities[c]);
}

function smartPunctuation(text: string): string {
  return text
    .replace(/\.\.\./g, '…')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/(^|[\s([{])"/g, '$1“')
    .replace(/"/g, '”')
    .replace(/(^|[\s([{])'/g, '$1‘')
    .replace(/'/g, '’');
}

// Diagram labels only ever use code spans and plain prose, so that is all this supports.
export function inlineMarkdown(text: string): string {
  return text
    .split(/(`[^`]+`)/)
    .map((part) =>
      part.startsWith('`') && part.endsWith('`') && part.length > 1
        ? `<code>${escapeHtml(part.slice(1, -1))}</code>`
        : escapeHtml(smartPunctuation(part)),
    )
    .join('');
}

// Lets long identifiers like ArchivePulseAPIClient wrap at their camelCase humps.
export function breakCamelCase(text: string): string {
  return escapeHtml(text).replace(/([a-z])([A-Z])/g, '$1<wbr>$2');
}

export function breakCamelCaseAndColons(text: string): string {
  return escapeHtml(text).replace(/([:a-z])([A-Z])/g, '$1<wbr>$2');
}
