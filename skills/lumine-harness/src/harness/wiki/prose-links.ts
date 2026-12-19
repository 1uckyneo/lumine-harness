import { existsSync } from 'node:fs';
import path from 'node:path';
import { marked } from '../vendor/marked.ts';
import { splitReference } from './reader-model.ts';
import type { CheckIssue, KnowledgeDocument } from './types.ts';

// Preserve line numbers for section attribution. A visible code block or
// diagram breaks a run of prose, even if there are no surrounding blank lines.
export function readingLines(body: string): string[] {
  const breaks = (raw: string) => raw.replace(/[^\n]/g, '');
  function read(block: ReturnType<typeof marked.lexer>[number]): string {
    const { type, raw } = block;
    if (block.type === 'list' || block.type === 'list_item' || block.type === 'blockquote') {
      // Children omit the marker and sometimes the trailing newline. Restore
      // the original prefix only on lines that still contain visible text.
      const children = 'items' in block ? block.items : block.tokens ?? [];
      const inner = children.map(read).join('').split('\n');
      return raw.split('\n').map((line, i) => {
        const text = inner[i] ?? '';
        return text && line.endsWith(text) ? line : text;
      }).join('\n');
    }
    if (type === 'code') return '<!-- block -->' + breaks(raw);
    if (type === 'def' || (type === 'html' && raw.trimStart().startsWith('<!--'))) return breaks(raw);
    if (!raw.includes('<!--') && !(raw.includes('`') && raw.trimEnd().includes('\n'))) return raw;
    return marked.Lexer.lexInline(raw).map(token => {
      if (token.type === 'html' && token.raw.startsWith('<!--')) return breaks(token.raw);
      if (token.type === 'codespan' && token.raw.includes('\n')) return breaks(token.raw);
      return token.raw;
    }).join('');
  }
  return marked.lexer(body).map(read).join('').split('\n');
}

/** Inspect links without rendering or executing HTML. Link-shaped code and image descriptions are inert. */
function visitLinks(tokens: ReturnType<typeof marked.Lexer.lexInline>, visit: (href: string, text: string) => void) {
  marked.walkTokens(tokens, token => {
    if (token.type === 'image') token.tokens = [];
    if (token.type === 'link') visit(token.href, token.text);
  });
}

export function sourceLinks(line: string) {
  const links: { href: string; label: string }[] = [];
  if (line.includes('source:')) visitLinks(marked.Lexer.lexInline(line), (href, text) => {
    if (href.startsWith('source:')) links.push({ href, label: text.trim() });
  });
  return links;
}

export function linkCounts(body: string): Map<string, number> {
  const counts = new Map<string, number>();
  if (body.includes('[')) visitLinks(marked.lexer(body), href => counts.set(href, (counts.get(href) ?? 0) + 1));
  return counts;
}

export function readerOnlyLinks(
  root: string, doc: KnowledgeDocument, wikiPaths: ReadonlyMap<string, string>, previousBody?: string
): CheckIssue[] {
  if (doc.body === previousBody) return [];
  const issues: CheckIssue[] = [];
  const existing = previousBody === undefined ? new Map<string, number>() : linkCounts(previousBody);
  for (const [href, count] of linkCounts(doc.body)) {
    // Real paths, local anchors, external URLs and source: links have other owners.
    const { id, fragment } = splitReference(href);
    if (!id || /[/?\\:]/.test(id) || count <= (existing.get(href) ?? 0)) continue;
    const target = wikiPaths.get(id);
    if (!target || existsSync(path.resolve(root, path.dirname(doc.path), id))) continue;
    const relative = path.posix.relative(path.posix.dirname(doc.path), target);
    const destination = relative.replaceAll('%', '%25').replaceAll('#', '%23') + (fragment ? '#' + fragment : '');
    issues.push({
      code: 'WIKI_LINK_REQUIRES_PATH', severity: 'warning', document: doc.id,
      message: doc.locale === 'zh-CN'
        ? `${doc.path} — 正文链接 ${href} 只在 Lumine 阅读器中可用。请链接到 <${destination}>。`
        : `${doc.path} — The link ${href} only opens in the Lumine reader. Link to <${destination}>.`
    });
  }
  return issues;
}
