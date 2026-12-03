// Markdown helpers shared by the generators of this site.

/** Markdown prose into MDX: escape what MDX reads as JSX or an expression, outside code spans and blocks. */
export function mdx(markdown) {
  return markdown
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(/[{}<]/g, (c) => ({ '{': '&#123;', '}': '&#125;', '<': '&lt;' })[c])))
    .join('');
}

/**
 * The callouts of a page are written as GitHub alerts, which GitHub renders as they are:
 *
 *     > [!WARNING]
 *     > Nobody can undo the call.
 *
 * Each generator turns them into the syntax of its output with `render(kind, body, indent)`, where `kind` is one of
 * `note`, `tip`, `important`, `warning`, `caution`, and `body` holds the lines of the alert without `> `. Code blocks
 * are left as they are.
 */
export const ALERT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'];

export function convertAlerts(markdown, render) {
  return markdown
    .split(/(```[\s\S]*?```)/)
    .map((part, index) => (index % 2 === 1 ? part : convertAlertsInProse(part, render)))
    .join('');
}

function convertAlertsInProse(text, render) {
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^([ \t]*)> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/.exec(lines[i]);
    if (!open) {
      out.push(lines[i]);
      continue;
    }
    const [, indent, kind] = open;
    const body = [];
    while (i + 1 < lines.length && lines[i + 1].startsWith(`${indent}>`)) {
      body.push(lines[i + 1].slice(indent.length).replace(/^> ?/, ''));
      i++;
    }
    out.push(render(kind.toLowerCase(), body.join('\n'), indent));
  }
  return out.join('\n');
}

/** Vocs callouts: `:::warning` … `:::`. Vocs has no `important` or `caution`: they become `info` and `danger`. */
export function vocsAlert(kind, body, indent) {
  const vocsKind = { note: 'note', tip: 'tip', important: 'info', warning: 'warning', caution: 'danger' }[kind];
  return [`${indent}:::${vocsKind}`, ...body.split('\n').map((line) => (line ? indent + line : line)), `${indent}:::`].join('\n');
}

/** GitBook hints, for the export to zama-ai/fhevm: `{% hint style="warning" %}` … `{% endhint %}`. */
export function gitbookAlert(kind, body, indent) {
  const style = { note: 'info', tip: 'success', important: 'info', warning: 'warning', caution: 'danger' }[kind];
  return [
    `${indent}{% hint style="${style}" %}`,
    ...body.split('\n').map((line) => (line ? indent + line : line)),
    `${indent}{% endhint %}`,
  ].join('\n');
}

/**
 * A link of the reference to a page of the doc is written `[title](docs:<page>.md#anchor)`, with the path of the page in
 * ../docs/. Each output resolves the link: the site to the URL of the page, the export to the path of the page in the
 * target. `toUrl(page)` gives the address; the anchor is kept.
 */
export function resolveDocsLinks(markdown, toUrl) {
  return markdown.replace(/\]\(docs:([^)#\s]+)(#[^)]*)?\)/g, (_, page, anchor) => `](${toUrl(page)}${anchor ?? ''})`);
}

/** The URL of a page of ../docs/ on the site: `concepts/x.md` → `/concepts/x`, `index.md` → `/`. */
export const siteUrlOfPage = (page) => `/${page.replace(/\.md$/, '').replace(/(^|\/)index$/, '')}`;
