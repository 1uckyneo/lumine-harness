import { parseDocument } from 'yaml';

export const canvasHeight = { min: 180, max: 1200 } as const;

/** The sole, inert article-extension grammar. Ordinary Markdown is never interpreted as a directive. */
export interface ViewCode { language: string; code: string; caption?: string; source?: string; }
interface ViewBase { version: 1; id: string; title?: string; }
export interface CodemapItem { layer: string; role: string; source: string; symbol?: string; note?: string; }
export type CalloutTone = 'invariant' | 'boundary' | 'warning' | 'note';
export interface TabItem { id: string; label: string; badge?: string; body: string; code?: ViewCode; source?: string; symbol?: string; }
export interface MetricItem { label: string; value: string; hint?: string; tone?: 'default' | 'good' | 'warn'; source?: string; }
export interface DesignShowcaseItem { label: string; path?: string; routeUrl?: string; componentPath?: string; states?: string[]; note?: string; }
export type DesignShowcaseKind = 'html-prototypes' | 'open-artifact' | 'in-place';

export type ViewBlock =
  | (ViewBase & { type: 'steps'; diagram?: string; items: { id: string; title: string; body: string; nodes?: string[]; source?: string; code?: ViewCode }[] })
  | (ViewBase & { type: 'comparison'; columns: { id: string; title: string }[]; rows: { label: string; values: string[] }[] })
  | (ViewBase & { type: 'term'; term: string; meaning: string })
  | (ViewBase & ViewCode & { type: 'code'; collapsed?: boolean })
  | (ViewBase & { type: 'details'; title: string; body: string })
  | (ViewBase & { type: 'explainer'; asset: string; text: string; input?: Record<string, string | number | boolean>; height?: number })
  | (ViewBase & { type: 'codemap'; items: CodemapItem[] })
  | (ViewBase & { type: 'decision'; choice: string; alternatives?: string[]; rationale: string; tradeoffs?: string; basis?: 'documented' | 'inferred'; source?: string })
  | (ViewBase & { type: 'callout'; tone: CalloutTone; body: string; source?: string })
  | (ViewBase & { type: 'tabs'; tabs: TabItem[] })
  | (ViewBase & { type: 'metrics'; items: MetricItem[] })
  | (ViewBase & { type: 'design-showcase'; kind: DesignShowcaseKind; items: DesignShowcaseItem[] });

type Row = Record<string, unknown>;
function object(value: unknown, label: string): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}: expected an object`);
  return value as Row;
}
function keys(row: Row, allowed: string[], label: string) {
  const unknown = Object.keys(row).find((key) => !allowed.includes(key));
  if (unknown) throw new Error(`${label}: unsupported field ${unknown}`);
}
function text(value: unknown, label: string, max = 24000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label}: expected nonempty text (max ${max})`);
  return value;
}
function id(value: unknown, label: string): string {
  const result = text(value, label, 100);
  if (!/^[a-zA-Z][a-zA-Z0-9_.-]*$/.test(result)) throw new Error(`${label}: expected a stable identifier`);
  return result;
}
/** Accepts either a stable source ID or a direct relative source path (optionally with repoId: prefix and #symbol / #L10-L30 anchor). */
function sourceRef(value: unknown, label: string): string {
  const result = text(value, label, 400).trim();
  if (/[\r\n\x00-\x1f\\]/.test(result) || result.startsWith('/') || result.split('/').includes('..')) {
    throw new Error(`${label}: invalid source reference`);
  }
  return result;
}
function assetRef(value: unknown, label: string): string {
  const result = text(value, label, 300).trim();
  if (/[\r\n\x00-\x1f\\]/.test(result) || result.startsWith('/') || result.split('/').includes('..')) {
    throw new Error(`${label}: invalid asset reference`);
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(result) && !result.startsWith('inline:')) {
    throw new Error(`${label}: URL assets are not allowed`);
  }
  return result;
}
function symbolText(value: unknown, label: string): string {
  const sym = text(value, label, 200);
  if (/[\r\n\x00-\x1f]/.test(sym)) throw new Error(`${label}: invalid characters`);
  return sym.trim();
}
function array(value: unknown, label: string, max: number, min = 1): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new Error(`${label}: expected ${min}–${max} items`);
  return value;
}
function unique(ids: string[], label: string) { if (new Set(ids).size !== ids.length) throw new Error(`${label}: duplicate identifier`); }
function code(value: unknown): ViewCode {
  const row = object(value, 'code'); keys(row, ['language', 'code', 'caption', 'source'], 'code');
  const result: ViewCode = { language: text(row.language, 'language', 30), code: text(row.code, 'code', 100000) };
  if (!/^[a-zA-Z0-9_+-]+$/.test(result.language)) throw new Error('language: unsupported identifier');
  if (row.caption !== undefined) result.caption = text(row.caption, 'caption', 500);
  if (row.source !== undefined) result.source = sourceRef(row.source, 'source');
  return result;
}

export function parseViewBlock(yaml: string): ViewBlock {
  if (yaml.length > 150000) throw new Error('view: content exceeds 150000 characters');
  const document = parseDocument(yaml, { uniqueKeys: true, strict: true, schema: 'core' });
  if (document.errors.length) throw new Error(document.errors[0].message);
  const row = object(document.toJS({ maxAliasCount: 0 }), 'view');
  if (row.version !== 1) throw new Error('view: unsupported version');
  const base: ViewBase = { version: 1, id: id(row.id, 'id') };
  if (row.title !== undefined) base.title = text(row.title, 'title', 160);
  const common = ['version', 'id', 'type', 'title'];
  switch (row.type) {
    case 'steps': {
      keys(row, [...common, 'diagram', 'items'], 'steps');
      const items = array(row.items, 'items', 20).map((value) => {
        const item = object(value, 'step'); keys(item, ['id', 'title', 'body', 'nodes', 'source', 'code'], 'step');
        const result: Extract<ViewBlock, { type: 'steps' }>['items'][number] = { id: id(item.id, 'step.id'), title: text(item.title, 'step.title', 160), body: text(item.body, 'step.body') };
        if (item.nodes !== undefined) result.nodes = array(item.nodes, 'nodes', 20).map((node) => id(node, 'node'));
        if (item.source !== undefined) result.source = sourceRef(item.source, 'source');
        if (item.code !== undefined) result.code = code(item.code);
        return result;
      });
      unique(items.map((item) => item.id), 'steps');
      return { ...base, type: 'steps', items, ...(row.diagram !== undefined ? { diagram: id(row.diagram, 'diagram') } : {}) };
    }
    case 'comparison': {
      keys(row, [...common, 'columns', 'rows'], 'comparison');
      const columns = array(row.columns, 'columns', 6).map((value) => {
        const column = object(value, 'column'); keys(column, ['id', 'title'], 'column');
        return { id: id(column.id, 'column.id'), title: text(column.title, 'column.title', 160) };
      });
      unique(columns.map((column) => column.id), 'columns');
      const rows = array(row.rows, 'rows', 30).map((value) => {
        const entry = object(value, 'row'); keys(entry, ['label', 'values'], 'row');
        const values = array(entry.values, 'values', 6).map((value) => text(value, 'value', 5000));
        if (values.length !== columns.length) throw new Error('row: values must correspond to every column');
        return { label: text(entry.label, 'row.label', 160), values };
      });
      return { ...base, type: 'comparison', columns, rows };
    }
    case 'term': keys(row, [...common, 'term', 'meaning'], 'term'); return { ...base, type: 'term', term: text(row.term, 'term', 160), meaning: text(row.meaning, 'meaning', 5000) };
    case 'details': keys(row, [...common, 'body'], 'details'); return { ...base, type: 'details', title: text(row.title, 'title', 160), body: text(row.body, 'body') };
    case 'code': {
      keys(row, [...common, 'language', 'code', 'caption', 'source', 'collapsed'], 'code');
      if (row.collapsed !== undefined && typeof row.collapsed !== 'boolean') throw new Error('collapsed: expected boolean');
      const entry = Object.fromEntries(['language', 'code', 'caption', 'source'].filter((key) => row[key] !== undefined).map((key) => [key, row[key]]));
      return { ...base, type: 'code', ...code(entry), ...(row.collapsed !== undefined ? { collapsed: row.collapsed as boolean } : {}) };
    }
    case 'explainer': {
      keys(row, [...common, 'asset', 'text', 'input', 'height'], 'explainer');
      const result: Extract<ViewBlock, { type: 'explainer' }> = { ...base, type: 'explainer', asset: assetRef(row.asset, 'asset'), text: text(row.text, 'text') };
      if (row.height !== undefined) {
        if (!Number.isInteger(row.height) || Number(row.height) < canvasHeight.min || Number(row.height) > canvasHeight.max) throw new Error('height: expected 180–1200');
        result.height = Number(row.height);
      }
      if (row.input !== undefined) {
        const input = object(row.input, 'input');
        if (Object.keys(input).length > 20 || JSON.stringify(input).length > 8000 || Object.values(input).some((value) => !['string', 'number', 'boolean'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value)))) throw new Error('input: expected at most 20 scalar values');
        result.input = input as Record<string, string | number | boolean>;
      }
      return result;
    }
    case 'codemap': {
      keys(row, [...common, 'items'], 'codemap');
      const items = array(row.items, 'items', 30).map((value) => {
        const entry = object(value, 'codemap.item');
        keys(entry, ['layer', 'role', 'source', 'symbol', 'note'], 'codemap.item');
        const item: CodemapItem = {
          layer: text(entry.layer, 'codemap.layer', 80),
          role: text(entry.role, 'codemap.role', 500),
          source: sourceRef(entry.source, 'codemap.source')
        };
        if (entry.symbol !== undefined) item.symbol = symbolText(entry.symbol, 'codemap.symbol');
        if (entry.note !== undefined) item.note = text(entry.note, 'codemap.note', 500);
        return item;
      });
      return { ...base, type: 'codemap', items };
    }
    case 'decision': {
      keys(row, [...common, 'choice', 'alternatives', 'rationale', 'tradeoffs', 'basis', 'source'], 'decision');
      const result: Extract<ViewBlock, { type: 'decision' }> = {
        ...base,
        type: 'decision',
        choice: text(row.choice, 'decision.choice', 2000),
        rationale: text(row.rationale, 'decision.rationale', 8000)
      };
      if (row.alternatives !== undefined) {
        result.alternatives = array(row.alternatives, 'decision.alternatives', 10).map((item) => text(item, 'decision.alternative', 1000));
      }
      if (row.tradeoffs !== undefined) result.tradeoffs = text(row.tradeoffs, 'decision.tradeoffs', 4000);
      if (row.basis !== undefined) {
        if (row.basis !== 'documented' && row.basis !== 'inferred') throw new Error('decision.basis: expected documented or inferred');
        result.basis = row.basis;
      }
      if (row.source !== undefined) result.source = sourceRef(row.source, 'decision.source');
      return result;
    }
    case 'callout': {
      keys(row, [...common, 'tone', 'body', 'source'], 'callout');
      const tone = row.tone;
      if (tone !== 'invariant' && tone !== 'boundary' && tone !== 'warning' && tone !== 'note') throw new Error('callout.tone: expected invariant, boundary, warning or note');
      const result: Extract<ViewBlock, { type: 'callout' }> = {
        ...base,
        type: 'callout',
        tone,
        body: text(row.body, 'callout.body', 12000)
      };
      if (row.source !== undefined) result.source = sourceRef(row.source, 'callout.source');
      return result;
    }
    case 'tabs': {
      keys(row, [...common, 'tabs'], 'tabs');
      const tabs = array(row.tabs, 'tabs', 12, 2).map((value) => {
        const entry = object(value, 'tabs.tab');
        keys(entry, ['id', 'label', 'badge', 'body', 'code', 'source', 'symbol'], 'tabs.tab');
        const tab: TabItem = {
          id: id(entry.id, 'tabs.tab.id'),
          label: text(entry.label, 'tabs.tab.label', 80),
          body: text(entry.body, 'tabs.tab.body', 16000)
        };
        if (entry.badge !== undefined) tab.badge = text(entry.badge, 'tabs.tab.badge', 40);
        if (entry.code !== undefined) tab.code = code(entry.code);
        if (entry.source !== undefined) tab.source = sourceRef(entry.source, 'tabs.tab.source');
        if (entry.symbol !== undefined) tab.symbol = symbolText(entry.symbol, 'tabs.tab.symbol');
        return tab;
      });
      unique(tabs.map((tab) => tab.id), 'tabs');
      return { ...base, type: 'tabs', tabs };
    }
    case 'metrics': {
      keys(row, [...common, 'items'], 'metrics');
      const items = array(row.items, 'items', 12).map((value) => {
        const entry = object(value, 'metrics.item');
        keys(entry, ['label', 'value', 'hint', 'tone', 'source'], 'metrics.item');
        const item: MetricItem = {
          label: text(entry.label, 'metrics.label', 100),
          value: text(String(entry.value ?? ''), 'metrics.value', 100)
        };
        if (entry.hint !== undefined) item.hint = text(entry.hint, 'metrics.hint', 300);
        if (entry.tone !== undefined) {
          if (entry.tone !== 'default' && entry.tone !== 'good' && entry.tone !== 'warn') throw new Error('metrics.tone: expected default, good or warn');
          item.tone = entry.tone;
        }
        if (entry.source !== undefined) item.source = sourceRef(entry.source, 'metrics.source');
        return item;
      });
      return { ...base, type: 'metrics', items };
    }
    case 'design-showcase': {
      keys(row, [...common, 'kind', 'items'], 'design-showcase');
      const kind = row.kind;
      if (kind !== 'html-prototypes' && kind !== 'open-artifact' && kind !== 'in-place') {
        throw new Error('design-showcase.kind: expected html-prototypes, open-artifact or in-place');
      }
      const items = array(row.items, 'items', 24).map((value) => {
        const entry = object(value, 'design-showcase.item');
        keys(entry, ['label', 'path', 'routeUrl', 'componentPath', 'states', 'note'], 'design-showcase.item');
        const item: DesignShowcaseItem = { label: text(entry.label, 'design-showcase.label', 120) };
        if (entry.path !== undefined) item.path = assetRef(entry.path, 'design-showcase.path');
        if (entry.routeUrl !== undefined) item.routeUrl = text(entry.routeUrl, 'design-showcase.routeUrl', 400);
        if (entry.componentPath !== undefined) item.componentPath = sourceRef(entry.componentPath, 'design-showcase.componentPath');
        if (entry.states !== undefined) item.states = array(entry.states, 'design-showcase.states', 12).map((s) => text(s, 'design-showcase.state', 60));
        if (entry.note !== undefined) item.note = text(entry.note, 'design-showcase.note', 500);
        return item;
      });
      return { ...base, type: 'design-showcase', kind, items };
    }
    default: throw new Error('view: unsupported type');
  }
}

/** Plain language remains available for indexing, terminal reading and failed interactive resources. */
export function viewBlockText(block: ViewBlock): string {
  const title = block.title ? `${block.title}\n\n` : '';
  switch (block.type) {
    case 'steps': return title + block.items.map((item, index) => `${index + 1}. ${item.title}\n${item.body}${item.code ? `\n${item.code.code}` : ''}`).join('\n\n');
    case 'comparison': return title + block.rows.map((row) => `${row.label}\n${block.columns.map((column, index) => `${column.title}：${row.values[index]}`).join('\n')}`).join('\n\n');
    case 'term': return `${title}${block.term}：${block.meaning}`;
    case 'code': return `${title}${block.caption ?? ''}\n${block.code}`;
    case 'details': return `${title}${block.body}`;
    case 'explainer': return `${title}${block.text}`;
    case 'codemap': return title + block.items.map((item) => `[${item.layer}] ${item.role}${item.symbol ? ` (${item.symbol})` : ''}${item.note ? ` — ${item.note}` : ''}`).join('\n');
    case 'decision': return `${title}选定方案：${block.choice}\n${block.alternatives?.length ? `备选方案：${block.alternatives.join('；')}\n` : ''}选型依据：${block.rationale}${block.tradeoffs ? `\n取舍与边界：${block.tradeoffs}` : ''}`;
    case 'callout': return `${title}[${block.tone}] ${block.body}`;
    case 'tabs': return title + block.tabs.map((tab) => `[${tab.label}] ${tab.body}${tab.code ? `\n${tab.code.code}` : ''}`).join('\n\n');
    case 'metrics': return title + block.items.map((item) => `${item.label}: ${item.value}${item.hint ? ` (${item.hint})` : ''}`).join('\n');
    case 'design-showcase': return title + block.items.map((item) => `${item.label}${item.path ? ` [${item.path}]` : ''}${item.componentPath ? ` (${item.componentPath})` : ''}${item.routeUrl ? ` ${item.routeUrl}` : ''}${item.note ? ` — ${item.note}` : ''}`).join('\n');
  }
}

// The language alone always denotes a code sample. Both the reader and the
// document scanner must see the same explicit opt-in before rendering a block.
export function lumineFenceKind(info: string): 'view' | 'html' | undefined {
  const label = info.trim();
  if (label === 'lumine-view' || /^yaml[ \t]+lumine$/.test(label)) return 'view';
  if (/^(?:html[ \t]+lumine|lumine-html)(?:[ \t]|$)/i.test(label)) return 'html';
  return undefined;
}

/** Keep nested examples inside longer code fences inert. Lines are one-based. */
export function* markdownFences(markdown: string) {
  const lines = markdown.split('\n');
  let fence: { marker: string; start: number; info: string } | undefined;
  for (const [index, line] of lines.entries()) {
    if (!fence) {
      const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.trimEnd());
      if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
        fence = { marker: open[1], start: index, info: open[2].trim() };
      }
      continue;
    }
    const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
    if (!close || !close[1].startsWith(fence.marker)) continue;
    const { start, info } = fence;
    yield { info, line: start + 1, endLine: index + 1, value: lines.slice(start + 1, index).join('\n') };
    fence = undefined;
  }
}

export function viewFences(markdown: string): { line: number; endLine: number; value: string }[] {
  const result = [];
  for (const { info, ...block } of markdownFences(markdown)) {
    if (lumineFenceKind(info) === 'view') result.push(block);
  }
  return result;
}

export interface HtmlFenceBlock {
  id: string;
  title: string;
  height?: number;
  src?: string;
  html: string;
  text: string;
  line: number;
  endLine: number;
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseHtmlFenceAttrs(info: string, fallbackIndex: number): { id: string; title: string; height?: number; src?: string } {
  const attrs: Record<string, string> = {};
  for (const match of info.matchAll(/([a-zA-Z_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/g)) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  const blockId = attrs.id && /^[a-zA-Z][a-zA-Z0-9_.-]*$/.test(attrs.id) ? attrs.id : `html-${fallbackIndex}`;
  const title = attrs.title?.trim() || `Interactive HTML ${fallbackIndex}`;
  const rawHeight = attrs.height ? Number(attrs.height) : undefined;
  const height = rawHeight !== undefined && Number.isInteger(rawHeight) && rawHeight >= canvasHeight.min && rawHeight <= canvasHeight.max ? rawHeight : undefined;
  const src = attrs.src?.trim() || undefined;
  return { id: blockId, title, ...(height ? { height } : {}), ...(src ? { src } : {}) };
}

/** Extract explicitly marked HTML canvases in document order. */
export function htmlFences(markdown: string): HtmlFenceBlock[] {
  const result: HtmlFenceBlock[] = [];
  for (const { info, value, line, endLine } of markdownFences(markdown)) {
    if (lumineFenceKind(info) !== 'html') continue;
    const html = value.trim();
    const meta = parseHtmlFenceAttrs(info, result.length + 1);
    result.push({ ...meta, html, text: stripHtmlToText(html) || meta.title, line, endLine });
  }
  return result;
}

/** Derived search text; never write this projection back over the Markdown source. */
export function viewMarkdownText(markdown: string): string {
  const lines = markdown.split('\n');
  const replacements: { line: number; endLine: number; text: string }[] = [];
  for (const fence of viewFences(markdown)) {
    try { replacements.push({ line: fence.line, endLine: fence.endLine, text: viewBlockText(parseViewBlock(fence.value)) }); }
    catch { /* Keep original text when invalid */ }
  }
  for (const fence of htmlFences(markdown)) {
    replacements.push({ line: fence.line, endLine: fence.endLine, text: `${fence.title}\n${fence.text}` });
  }
  replacements.sort((a, b) => b.line - a.line);
  for (const item of replacements) {
    lines.splice(item.line - 1, item.endLine - item.line + 1, item.text);
  }
  return lines.join('\n');
}
