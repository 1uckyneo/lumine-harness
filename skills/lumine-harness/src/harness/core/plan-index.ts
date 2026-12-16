import path from 'node:path';
import { marked } from '../vendor/marked.ts';
import type { ContractIssue } from './documents.ts';
import type { PlanDocEntry } from './plans-manager.ts';

const headings = {
  plans: ['方案目录', 'Plan Index'],
  specs: ['规格目录', 'Spec Index'],
  tasks: ['任务目录', 'Task Index'],
  design: ['设计目录', 'Design Index'],
  validation: ['验收目录', 'Validation Index'],
};

type IndexKind = keyof typeof headings;

// Resolve links only against known targets. Never open a file mentioned by a README.
export function readPlanIndex<T>(
  overview: PlanDocEntry | undefined,
  kind: IndexKind,
  items: T[],
  paths: (item: T) => (string | undefined)[],
  issues?: ContractIssue[],
): { ordered: T[]; labels: Map<T, string> } {
  const labels = new Map<T, string>();
  if (!overview || (!items.length && !issues)) return { ordered: items, labels };
  const directory = path.posix.dirname(overview.path);
  const targets = new Map<string, T[]>();
  for (const item of items) {
    // One design registration document may describe several in-place views.
    for (const key of new Set(paths(item))) {
      if (!key) continue;
      const matches = targets.get(key);
      if (matches) matches.push(item);
      else targets.set(key, [item]);
    }
  }

  const useLink = (href: string, text: string) => {
    const direct = kind === 'design' ? targets.get(href) : undefined;
    if (!href || (href.startsWith('#') && !direct)) return;
    let rel = href.split(/[?#]/, 1)[0];
    try { rel = decodeURIComponent(rel); } catch { /* unresolved literal */ }
    const key = path.posix.join(directory, rel).replace(/\/$/, '');
    const matches = direct ?? targets.get(key);
    if (matches?.some(item => !labels.has(item))) {
      for (const item of matches) if (!labels.has(item)) {
        labels.set(item, text.trim().replace(/^[*_`~\s]+|[*_`~\s]+$/g, ''));
      }
      return;
    }
    const duplicate = !!matches;
    issues?.push({
      code: duplicate ? 'PLAN_INDEX_DUPLICATE' : 'PLAN_INDEX_INVALID',
      severity: 'warning',
      path: overview.path,
      message: overview.path + ': ' + (duplicate ? 'Repeated entry' : 'Missing or out-of-scope entry') + ' "' + href + '".',
      remediation: duplicate ? 'Keep one link per item in the index.' : 'Update the link or move it outside the index.'
    });
  };
  for (const { block, index } of indexBlocks(overview.markdown, kind)) {
    if (!index) continue;
    marked.walkTokens([block], token => {
      if (token.type === 'image') token.tokens = [];
      if (token.type === 'link') useLink(token.href, token.text);
    });
  }
  return { ordered: [...labels.keys(), ...items.filter(item => !labels.has(item))], labels };
}

// Only the navigation blocks are excluded from task/acceptance data. The original
// Markdown is still rendered, including status summaries outside these blocks.
function* indexBlocks(markdown: string, kind: IndexKind) {
  let inSection = false;
  for (const block of marked.lexer(markdown)) {
    if (block.type === 'heading' && block.depth <= 2) {
      inSection = block.depth === 2 && headings[kind].includes(block.text.trim());
    }
    yield { block, index: inSection && (block.type === 'list' || block.type === 'table') };
  }
}

export function withoutIndexLinks(markdown: string, kind: IndexKind): string {
  let content = '';
  for (const { block, index } of indexBlocks(markdown, kind)) {
    let navigation = false;
    if (index) marked.walkTokens([block], token => { if (token.type === 'link') navigation = true; });
    content += navigation ? '\n' : block.raw;
  }
  return content;
}
