// Markdown helpers shared by the generators of this site.

/** Markdown prose into MDX: escape what MDX reads as JSX or an expression, outside code spans and blocks. */
export function mdx(markdown) {
  return markdown
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(/[{}<]/g, (c) => ({ '{': '&#123;', '}': '&#125;', '<': '&lt;' })[c])))
    .join('');
}
