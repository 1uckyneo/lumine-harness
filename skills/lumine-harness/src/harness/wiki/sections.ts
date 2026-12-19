import type { Section } from './types.ts';

// Keep metadata as plain text in the reader and out of both the checker and Mermaid.
export function diagramSource(raw: string) {
  const code = raw.replace(/^[ \t]*%%[ \t]*(?:caption|title|id)[ \t]*:.*$/gm, '');
  const tooLarge = raw.length > 50_000 || (code.match(/-->|--\)|==>|->>|-->>/g)?.length ?? 0) > 300;
  const unsafe = /%%\{|^---\s*$|\bclick\s|<\/?(?:script|iframe)|javascript:|https?:\/\//mi.test(code);
  return { code, tooLarge, unsafe };
}

// Use identical block boundaries for headings, Mermaid, views and HTML.
// Keep source indices even when an entire commented example is hidden.
export function* markdownStructure(lines: string[]) {
  let fence: { marker: string; start: number; info: string; indent: number } | undefined;
  let comment = false;
  for (const [index, line] of lines.entries()) {
    if (!fence) {
      // A list marker can share the first line of a fence or comment.
      // Its closing delimiter must not start a new block.
      const content = line.replace(/^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]{1,4}/, '');
      if (comment || /^ {0,3}<!--/.test(content)) {
        comment = !line.includes('-->');
        continue;
      }
      const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(content.trimEnd());
      if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
        fence = { marker: open[1], start: index, info: open[2].trim(), indent: line.length - content.length };
      } else yield { kind: 'line' as const, index, line };
      continue;
    }
    const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(
      fence.indent && line.startsWith(' '.repeat(fence.indent)) ? line.slice(fence.indent) : line
    );
    if (!close || !close[1].startsWith(fence.marker)) continue;
    const { start, info } = fence;
    yield { kind: 'fence' as const, start, end: index, info };
    fence = undefined;
  }
}

/** The Markdown source owns section identity. Generated heading slugs remain readable but are not stable references. */
export function parseSections(body: string): Section[] {
  const lines = body.replaceAll('\r\n', '\n').split('\n');
  const headings: { id: string; title: string; level: number; line: number; stable: boolean }[] = [];
  let pendingAnchor: string | null = null;
  const used = new Set<string>();
  for (const block of markdownStructure(lines)) {
    if (block.kind !== 'line') continue;
    const { index, line } = block;
    const anchor = /^\s*<a\s+id=["']([\p{L}\p{N}_.:-]+)["']\s*>\s*<\/a>\s*$/u.exec(line);
    if (anchor) { pendingAnchor = anchor[1]; continue; }
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!heading) { if (line.trim()) pendingAnchor = null; continue; }
    const title = heading[2], base = pendingAnchor ?? (title.toLocaleLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').trim().replace(/\s+/g, '-') || `section-${headings.length + 1}`);
    let id = base, suffix = 2;
    if (pendingAnchor && used.has(id)) throw new Error(`SECTION_ID_DUPLICATE:${id}`);
    while (used.has(id)) id = `${base}-${suffix++}`;
    used.add(id); headings.push({ id, title, level: heading[1].length, line: index, stable: Boolean(pendingAnchor) }); pendingAnchor = null;
  }
  return headings.map((heading, index) => {
    const end = headings.slice(index + 1).find((next) => next.level <= heading.level)?.line ?? lines.length;
    const parent = headings.slice(0, index).reverse().find((previous) => previous.level < heading.level);
    return { id: heading.id, title: heading.title, level: heading.level, ...(parent ? { parentId: parent.id } : {}), startLine: heading.line + 1, endLine: end, body: lines.slice(heading.line, end).join('\n').trim(), stable: heading.stable, sources: [] };
  });
}
