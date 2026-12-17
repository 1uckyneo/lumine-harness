import { createHash, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fchmodSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from '../vendor/yaml.ts';
import { marked } from '../vendor/marked.ts';
import { isExcluded } from '../wiki/files.ts';
import { loadProjectConfig, resolveProjectPath } from './project-config.ts';
import { parseViewBlock, viewFences } from '../wiki/view-blocks.ts';
import { readPlanIndex, withoutIndexLinks } from './plan-index.ts';
import type { ContractIssue } from './documents.ts';

export type PlanStatus = 'draft' | 'spec-review' | 'design-review' | 'tasks-ready' | 'in-progress' | 'verified' | 'archived';
export type AcceptanceDimStatus = 'passed' | 'failed' | 'pending' | 'unverified' | 'na';
export type HumanAcceptanceStatus = 'approved' | 'failed' | 'pending' | 'unverified' | 'na';

export interface AcceptanceItem {
  acId: string;
  title: string;
  description: string;
  automated: AcceptanceDimStatus;
  runtime: AcceptanceDimStatus;
  knowledge: AcceptanceDimStatus;
  human: HumanAcceptanceStatus;
  humanEvidenceMissing?: true;
  evidenceNote?: string;
}

export interface PlanDesignBoard {
  id: string;
  label: string;
  kind: 'html-prototype' | 'open-artifact-board' | 'in-place-ui';
  filePath?: string;
  canvasDir?: string;
  artifactFiles?: string[];
  routeUrl?: string;
  componentPath?: string;
  registrationPath?: string;
  states?: string[];
  note?: string;
  staticUrl?: string;
}

export interface PlanSubSpec {
  slug: string;
  title: string;
  path: string;
  markdown: string;
}

export interface PlanDocEntry {
  slug: string;
  title: string;
  path: string;
  markdown: string;
  isOverview?: boolean;
  tasksSummary?: PlanTasksSummary;
}

export interface PlanValidationAsset {
  name: string;
  path: string;
  kind: 'image' | 'evidence';
  mimeType: string;
  staticUrl?: string;
}

export interface PlanTasksSummary {
  total: number;
  done: number;
  pending: number;
}

export interface LatestVerifySummary {
  ok: boolean;
  commandStatus: 'passed' | 'failed' | 'skipped' | 'not-configured' | 'unknown';
  verifiedAt: string;
  workspaceFingerprint: string;
  changedCodeCount: number;
  needsSyncDocs: string[];
  checks: Array<{ name: string; ok: boolean; summary: string; level?: 'info' | 'warning' }>;
}

export interface PlanPackage {
  id: string;
  slug: string;
  title: string;
  summary: string;
  status: PlanStatus;
  mode: 'package' | 'multi';
  archived: boolean;
  updatedAt: string;
  rootPath: string;
  specMarkdown?: string;
  specPath?: string;
  subSpecs: PlanSubSpec[];
  specDocs: PlanDocEntry[];
  tasksMarkdown?: string;
  tasksPath?: string;
  taskDocs: PlanDocEntry[];
  tasksSummary?: PlanTasksSummary;
  validationMarkdown?: string;
  validationPath?: string;
  validationDocs: PlanDocEntry[];
  validationAssets: PlanValidationAsset[];
  designOverview?: PlanDocEntry;
  designBoards: PlanDesignBoard[];
  acceptance: AcceptanceItem[];
  acceptanceIssues?: ContractIssue[];
}

const slash = (value: string): string => value.split(path.sep).join('/');
const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

export function isValidPlanSlug(slug: string): boolean {
  if (!slug || slug.length > 120 || slug !== slug.trim()) return false;
  if (/^(?:archive|index|readme)$/i.test(slug) || isExcluded(slug)) return false;
  if (/[\\/:*?"<>|\x00-\x1f\x7f]/.test(slug) || /[. ]$/.test(slug) || WINDOWS_RESERVED.test(slug)) return false;
  return /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,119}$/u.test(slug);
}

function makeBoardId(prefix: string, index: number, filePath: string): string {
  const stem = path.posix.basename(filePath, path.posix.extname(filePath));
  const ascii = stem.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  if (ascii) return `${prefix}-${index + 1}-${ascii}`;
  return `${prefix}-${index + 1}-${createHash('sha256').update(filePath).digest('hex').slice(0, 8)}`;
}

const ASSET_MIME: Record<string, { kind: 'image' | 'evidence'; mimeType: string }> = {
  '.png': { kind: 'image', mimeType: 'image/png' },
  '.jpg': { kind: 'image', mimeType: 'image/jpeg' },
  '.jpeg': { kind: 'image', mimeType: 'image/jpeg' },
  '.webp': { kind: 'image', mimeType: 'image/webp' },
  '.svg': { kind: 'image', mimeType: 'image/svg+xml' },
  '.json': { kind: 'evidence', mimeType: 'application/json; charset=utf-8' },
  '.txt': { kind: 'evidence', mimeType: 'text/plain; charset=utf-8' },
  '.log': { kind: 'evidence', mimeType: 'text/plain; charset=utf-8' }
};

export function parseFrontmatter(markdown: string): { meta: Record<string, unknown>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
  if (!match) return { meta: {}, body: markdown };
  try {
    const parsed = parseYaml(match[1], { maxAliasCount: 0, uniqueKeys: true });
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { meta: parsed as Record<string, unknown>, body: markdown.slice(match[0].length) };
    }
  } catch { /* fallback to empty frontmatter */ }
  return { meta: {}, body: markdown.slice(match[0].length) };
}

function firstHeading(body: string, fallback: string): string {
  return /^#\s+(.+?)\s*#*\s*$/m.exec(body)?.[1]?.trim() || fallback;
}

function firstParagraph(body: string): string {
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^(?:#|>|```|~~~|\||[-*+]\s|<!--|<a\s)/.test(trimmed)) continue;
    return trimmed.slice(0, 280);
  }
  return '';
}

function normalizeStatus(value: unknown, archived: boolean): PlanStatus {
  if (archived) return 'archived';
  const raw = String(value ?? 'draft').toLowerCase();
  if (['draft', 'spec-review', 'design-review', 'tasks-ready', 'in-progress', 'verified', 'archived'].includes(raw)) {
    return raw as PlanStatus;
  }
  if (raw === 'plan-ready') return 'tasks-ready';
  if (raw === 'active' || raw === 'ready') return 'in-progress';
  if (raw === 'completed' || raw === 'historical') return 'archived';
  return 'draft';
}

function plainToken(text: string): string {
  return text.trim().replace(/^(?:`([^`]+)`|\*\*(.+)\*\*)$/, '$1$2').trim();
}

function acceptanceStatus(text: string, human: boolean): AcceptanceDimStatus | HumanAcceptanceStatus | undefined {
  const v = plainToken(text).toLowerCase();
  if (/^(?:pass|passed|ok|yes|通过|已通过|✓|✅)$/.test(v)) return human ? 'approved' : 'passed';
  if (human && /^(?:approved|已验收|已确认)$/.test(v)) return 'approved';
  if (/^(?:fail|failed|no|失败|未通过|✗|❌)$/.test(v)) return 'failed';
  if (/^(?:na|n\/a|not applicable|不适用|-|—)$/.test(v)) return 'na';
  if (/^(?:unverified|未验证)$/.test(v)) return 'unverified';
  if (/^(?:pending|待完成|待验收|待验证|待确认|待签收|待|未完成)$/.test(v)) return 'pending';
}

const acceptanceColumns = {
  automated: /^(?:自动化(?:测试|验证)?|automated(?: tests?)?|automation)$/i,
  runtime: /^(?:真实运行|运行(?:\/实机)?|实机(?:验证)?|runtime)$/i,
  knowledge: /^(?:知识(?:同步)?|knowledge(?: sync)?)$/i,
  human: /^(?:人工(?:验收)?|人类验收|human(?: acceptance)?)$/i
};
type Dimension = keyof typeof acceptanceColumns;
const dimensions = Object.keys(acceptanceColumns) as Dimension[];

function hasHumanConfirmation(acId: string, note: string): boolean {
  // Require an affirmative sign-off in this item's own evidence, never a bare report date.
  const text = note.replace(/<!--[\s\S]*?-->/g, '').trim();
  if (text.match(/AC-[A-Za-z0-9_-]+/gi)?.some(id => id !== acId)) return false;
  // Only explicit verdicts override an older marker. Descriptions of product states
  // (for example “撤回确认弹窗显示正确”) can appear alongside a valid sign-off.
  const clauses = text.split(/[，,。；;\n]/).map(part => part.trim());
  const withdrawn = /(?:撤回|撤销)了?(?:本项|本次)?(?:签收|确认|验收|批准)?[.!！]?$/;
  const denied = /(?:用户|人类|验收人|人工|验收)(?:尚未|未|拒绝|不)(?:签收|确认|批准|接受|通过)[.!！]?$/;
  const negative = /\b(?:(?:approval|sign-off|confirmation) (?:was |is )?(?:revoked|withdrawn)|(?:revoked|withdrew) (?:the )?(?:approval|sign-off|confirmation)|(?:no longer|not|never) (?:approved|confirmed|signed off))\b|^(?:revoked|withdrawn)[.!]?$/i;
  if (clauses.some(part => {
    const verdict = part.replace(/(?:（对话代录）|\(recorded from chat\))$/i, '').trim();
    return withdrawn.test(verdict) || denied.test(verdict) || negative.test(verdict);
  })) return false;
  // Keep the legacy reviewer marker only as a complete phrase. A reviewer may be another agent.
  const reviewer = /^(?:approved|confirmed|signed off) by (?:the )?reviewer[.!]?$/i;
  const zh = /(?:^|[（(，,。；;：:\s])(?:人工|人类|用户|验收人)(?:已|明确)?(?:签收|验收通过|批准|确认通过|确认(?=于\s*\d{4}[-年]))(?=$|于|[（）()，,。；;：:\s])/;
  const en = /\b(?:(?:approved|confirmed|signed off) by (?:the )?(?:user|customer|client|human)|human (?:confirmed|approved|signed off))(?=$|[\s.,;:)])/i;
  // Scope negative modifiers to the sign-off clause. Product evidence may describe failure states.
  return reviewer.test(text) || clauses.some(clause => {
    if (/(?:未|无|没有|待|需|拒绝|取消|撤回|不).{0,12}(?:确认|签收|验收|批准|通过|接受|同意)|\b(?:no|not|never|awaiting|pending|rejected|declined)\b/i.test(clause)) return false;
    return zh.test(clause) || en.test(clause);
  });
}

function parseTasksSummary(markdown?: string): PlanTasksSummary | undefined {
  if (!markdown) return undefined;
  let done = 0;
  let pending = 0;
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const match = /^\s*[-*+]\s+\[([ xX])\]\s+/.exec(line);
    if (!match) continue;
    if (match[1].toLowerCase() === 'x') done++;
    else pending++;
  }
  if (done + pending === 0) return undefined;
  return { total: done + pending, done, pending };
}

function parseAcceptanceCriteria(specs: PlanDocEntry[], validation: PlanDocEntry[], issues: ContractIssue[]): AcceptanceItem[] {
  const rows = new Map<string, AcceptanceItem>();
  const ensure = (acId: string, title = '', description = '') => {
    const row = rows.get(acId) ?? {
      acId, title: title || acId, description,
      automated: 'pending', runtime: 'pending', knowledge: 'pending', human: 'pending'
    };
    rows.set(acId, row);
    return row;
  };

  // Specs define the criteria. Keep complete Markdown steps and never infer results from spec examples.
  const definitions = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const { markdown, path: source } of specs) {
    const blocks = marked.lexer(parseFrontmatter(markdown).body);
    for (const [i, block] of blocks.entries()) {
      if (block.type !== 'heading' || block.depth < 2 || block.depth > 4) continue;
      const ac = /^(AC-[A-Za-z0-9_-]+)\s*[:：\-—]?\s*(.*)$/.exec(block.text);
      if (!ac) continue;
      const first = definitions.get(ac[1]);
      if (first) {
        ambiguous.add(ac[1]);
        issues.push({ code: 'ACCEPTANCE_ID_DUPLICATE', severity: 'warning', path: source,
          message: ac[1] + ' is defined in both ' + first + ' and ' + source + '.',
          remediation: 'Use distinct IDs within a plan. Match each validation row to its actual criterion.' });
        continue;
      }
      definitions.set(ac[1], source);
      let description = '';
      for (let j = i + 1; j < blocks.length; j++) {
        const part = blocks[j];
        if (part.type === 'heading' && part.depth <= 4) break;
        if (part.type !== 'html') description += part.raw;
      }
      ensure(ac[1], ac[2].trim(), description.trim());
    }
  }

  // The overview comes first, before presentation ordering. A later report cannot overwrite it.
  const recorded = new Set<string>();
  for (const doc of validation) {
    const { body } = parseFrontmatter(doc.markdown);
    const blocks = marked.lexer(body);
    const summary = /^(?:(?:分层)?验收(?:汇总|记录|矩阵)|(?:layered )?acceptance (?:summary|record|matrix)|validation summary)$/i;
    const hasSummary = blocks.some(b => b.type === 'heading' && summary.test(b.text.trim()));
    let summaryDepth = hasSummary ? 0 : 1;
    // Read aligned tables first, even when an old shorthand appears above the current table.
    const legacy: { raw: string; at: number }[] = [];
    let line = doc.markdown.slice(0, doc.markdown.length - body.length).split('\n').length;
    const record = (id: string, fields: Partial<Record<Dimension, string>>, note: string, at: number, title = '') => {
      const ac = /^(AC-[A-Za-z0-9_-]+)(?:\s*[:：—]\s*|\s+|$)(.*)$/.exec(plainToken(id));
      if (!ac) return;
      const row = ensure(ac[1], title || ac[2]);
      const location = doc.path + ':' + at;
      if (recorded.has(row.acId)) {
        if (dimensions.some(key => fields[key] && acceptanceStatus(fields[key]!, key === 'human') !== row[key])) {
          issues.push({ code: 'ACCEPTANCE_CONFLICT', severity: 'warning', path: doc.path,
            message: location + ' conflicts with the first validation record for ' + row.acId + '.',
            remediation: 'Keep one current record per acceptance item in the summary.' });
        }
        return;
      }
      recorded.add(row.acId);
      for (const key of dimensions) {
        const value = fields[key];
        if (value === undefined) continue;
        const status = acceptanceStatus(value, key === 'human');
        if (!status) {
          issues.push({ code: 'ACCEPTANCE_STATUS_UNKNOWN', severity: 'warning', path: doc.path,
            message: location + ' ' + row.acId + ' has an unknown ' + key + ' status. Displayed as pending.',
            remediation: 'Use an acceptance status from the project vocabulary.' });
        } else if (key === 'human') {
          if (status !== 'passed') row.human = status;
        } else if (status !== 'approved') row[key] = status;
      }
      if (note) row.evidenceNote = note;
      if (row.human === 'approved' && ambiguous.has(row.acId)) {
        row.humanEvidenceMissing = true;
      }
      if (row.human === 'approved' && !hasHumanConfirmation(row.acId, note)) {
        row.humanEvidenceMissing = true;
        issues.push({ code: 'HUMAN_ACCEPTANCE_PREMATURE', path: doc.path,
          message: location + ' ' + row.acId + ' marks human acceptance as approved without a human sign-off in its evidence.',
          remediation: 'Keep this item pending until the user confirms it. Record the explicit confirmation in its evidence cell.' });
      }
    };
    for (const block of blocks) {
      const start = line;
      line += block.raw.split('\n').length - 1;
      if (block.type === 'heading') {
        const heading = block.text.trim();
        if (summary.test(heading) || (!hasSummary && (block.depth === 1
          || /^(?:分层验收|结论|验收结果|acceptance|results)$/i.test(heading)))) summaryDepth = block.depth;
        else if (!hasSummary || block.depth <= summaryDepth) summaryDepth = 0;
        continue;
      }
      if (!summaryDepth) continue;
      if (block.type === 'table') {
        const headers: string[] = block.header.map((cell: { text: string }) => plainToken(cell.text).replace(/\s*\/\s*/g, '/'));
        const id = headers.findIndex(h => /^(?:AC(?:[ -]?(?:ID|编号))?|ID|编号|验收项编号|验收编号)$/i.test(h));
        const acIndex = id >= 0 ? id : headers.findIndex(h => /^(?:验收项|验收标准|criterion)$/i.test(h));
        const title = headers.findIndex((h, i) => i !== acIndex && /^(?:验收项|标题|名称|title|criterion)$/i.test(h));
        const note = headers.findIndex(h => /^(?:证据|备注|说明|evidence|notes?)/i.test(h));
        const columns = dimensions.map(key => headers.findIndex(h => acceptanceColumns[key].test(h)));
        if (acIndex < 0 || columns.includes(-1)) continue;
        for (const [i, cells] of block.rows.entries()) {
          const fields = Object.fromEntries(dimensions.map((key, j) => [key, cells[columns[j]].text]));
          record(cells[acIndex].text, fields, cells[note]?.text ?? '', start + i + 2, cells[title]?.text);
        }
      } else if (block.type === 'paragraph') {
        for (const [i, raw] of block.raw.split('\n').entries()) {
          if (raw.trimStart().startsWith('|')) legacy.push({ raw, at: start + i });
        }
      } else if (block.type === 'list') {
        // Never rescan nested fences or child lists as validation records.
        let at = start;
        for (const item of block.items) {
          if (item.tokens[0]?.type === 'text') legacy.push({ raw: item.raw.split('\n', 1)[0], at });
          at += item.raw.split('\n').length - 1;
        }
      }
    }
    for (const { raw, at } of legacy) {
      const cells = /^\s*\|(.+)\|\s*$/.exec(raw)?.[1].split(/(?<!\\)\|/).map(c => c.trim());
      if (cells && cells.length >= 5 && cells.length <= 7) {
        const offset = cells.length === 7 ? 2 : 1;
        record(cells[0], Object.fromEntries(dimensions.map((key, j) => [key, cells[offset + j]])),
          cells[offset + 4] ?? '', at, offset === 2 ? cells[1] : '');
        continue;
      }
      const bullet = /^\s*[-*+]\s+(\*{0,2}AC-[A-Za-z0-9_-]+\*{0,2})\s*[:：]\s*(.*)$/.exec(raw);
      if (!bullet) continue;
      const [, statuses, note, parenthetical] = /^(.+?)(?:\s+(?:—|--|\|)\s+(.+)|[（(](.+)[）)])?$/.exec(bullet[2]) ?? [];
      if (!statuses) continue;
      const fields: Partial<Record<Dimension, string>> = {};
      const valid = statuses.split(/[·,，、;；]/).every(pair => {
        const match = /^(.+?)(?:\s*[:：=]\s*|\s+)(\S+)$/.exec(pair.trim());
        const key = match && dimensions.find(k => acceptanceColumns[k].test(match[1]));
        if (!match || !key) return false;
        fields[key] = match[2];
        return true;
      });
      if (valid) record(bullet[1], fields, note ?? parenthetical ?? '', at);
    }
  }
  return [...rows.values()];
}

// Plan prose is intentionally independent of Git ignore rules. Never follow linked ancestors.
function visiblePlanPath(root: string, relative: string): boolean {
  if (isExcluded(relative) || path.isAbsolute(relative)) return false;
  let current = root;
  for (const part of relative.split('/')) {
    if (part === '..') return false;
    current = path.join(current, part);
    if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) return false;
  }
  return true;
}

function discoverHtmlFiles(root: string, dirRelative: string): string[] {
  const absolute = resolveProjectPath(root, dirRelative, 'plan design directory');
  if (!existsSync(absolute) || !statSync(absolute).isDirectory()) return [];
  const found: string[] = [];
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || entry.name.startsWith('.') || isExcluded(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '_blobs' || entry.name === '_agent' || entry.name === 'validation' || entry.name === 'open-artifacts') continue;
        if (existsSync(path.join(full, 'project', 'canvas.json')) || existsSync(path.join(full, '.artifact.json')) || existsSync(path.join(full, 'artifact.json'))) continue;
        visit(full);
      } else if (entry.isFile() && /\.html?$/i.test(entry.name) && !entry.name.endsWith('.dc.html')) {
        found.push(slash(path.relative(root, full)));
      }
    }
  };
  visit(absolute);
  return found.sort();
}

function discoverValidationAssets(root: string, validationDirRel: string): PlanValidationAsset[] {
  if (!visiblePlanPath(root, validationDirRel)) return [];
  const absDir = resolveProjectPath(root, validationDirRel, 'plan validation directory');
  if (!existsSync(absDir) || !statSync(absDir).isDirectory()) return [];
  const assets: PlanValidationAsset[] = [];
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || entry.name.startsWith('.') || isExcluded(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        visit(full);
      } else if (entry.isFile()) {
        if (/^(?:README|validation)\.md$/i.test(entry.name)) continue;
        const ext = path.extname(entry.name).toLowerCase();
        const info = ASSET_MIME[ext];
        if (!info) continue;
        assets.push({
          name: slash(path.relative(absDir, full)),
          path: slash(path.relative(root, full)),
          kind: info.kind,
          mimeType: info.mimeType
        });
      }
    }
  };
  visit(absDir);
  return assets.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

const OPEN_ARTIFACT_READABLE_EXT = /\.(?:json|html?|css|js|mjs|cjs|ts|tsx|jsx|md|txt|svg|ya?ml)$/i;
const OPEN_ARTIFACT_SKIP_DIR = new Set(['node_modules', '_blobs', '_agent', '.git', 'dist', 'build']);

function collectOpenArtifactFiles(root: string, absDir: string, limit = 40): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    if (files.length >= limit) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= limit) break;
      if (entry.isSymbolicLink() || entry.name.startsWith('.') || isExcluded(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (OPEN_ARTIFACT_SKIP_DIR.has(entry.name)) continue;
        walk(full);
      } else if (entry.isFile() && OPEN_ARTIFACT_READABLE_EXT.test(entry.name)) {
        files.push(slash(path.relative(root, full)));
      }
    }
  };
  walk(absDir);
  return files;
}

function readOpenArtifactDirectory(root: string, rawDirRel: string, index = 0): PlanDesignBoard | null {
  try {
    const normalized = rawDirRel.replace(/\/project\/canvas\.json$/, '').replace(/\/canvas\.json$/, '').replace(/\/+$/, '');
    if (!normalized || !visiblePlanPath(root, normalized)) return null;
    const absDir = resolveProjectPath(root, normalized, 'open-artifacts directory');
    if (!existsSync(absDir) || !statSync(absDir).isDirectory()) return null;
    const artifactFiles = collectOpenArtifactFiles(root, absDir);
    let label = path.posix.basename(normalized).replace(/[-_]+/g, ' ');
    // Best-effort title hint from optional project/canvas.json without locking any schema version.
    const optionalCanvas = path.join(absDir, 'project', 'canvas.json');
    if (visiblePlanPath(root, normalized + '/project/canvas.json') && lstatSync(optionalCanvas, { throwIfNoEntry: false })?.isFile()) {
      try {
        const parsed = JSON.parse(readFileSync(optionalCanvas, 'utf8')) as { title?: unknown };
        if (typeof parsed?.title === 'string' && parsed.title.trim()) label = parsed.title.trim();
      } catch { /* ignore non-JSON or future format */ }
    }
    return {
      id: makeBoardId('oa', index, normalized),
      label,
      kind: 'open-artifact-board',
      canvasDir: normalized,
      artifactFiles,
    };
  } catch {
    return null;
  }
}

function readOpenArtifactCanvasBoards(root: string, canvasRelDir: string): PlanDesignBoard[] {
  const board = readOpenArtifactDirectory(root, canvasRelDir, 0);
  return board ? [board] : [];
}

function extractDesignBoardsFromMarkdown(root: string, { path: registrationPath, markdown }: PlanDocEntry, existing: PlanDesignBoard[]): void {
  const baseDirRel = path.posix.dirname(registrationPath);
  const addUnique = (board: PlanDesignBoard) => {
    if ((board.filePath && !visiblePlanPath(root, board.filePath)) || (board.canvasDir && !visiblePlanPath(root, board.canvasDir))) return;
    if (existing.some(item => (board.filePath && item.filePath === board.filePath)
      || (board.canvasDir && item.canvasDir === board.canvasDir))) return;
    if (board.kind === 'in-place-ui') {
      // An in-place route often ends in /list. Use its complete identity, independent of index order.
      const identity = JSON.stringify([path.posix.basename(baseDirRel), path.posix.basename(registrationPath), board.routeUrl, board.componentPath, board.id]);
      board.id = 'inplace-' + createHash('sha256').update(identity).digest('hex').slice(0, 16);
      board.registrationPath = registrationPath;
    }
    if (existing.some(item => item.id === board.id)) return;
    existing.push(board);
  };
  const { meta, body } = parseFrontmatter(markdown);

  if (typeof meta.openArtifact === 'string' && meta.openArtifact.trim()) {
    for (const board of readOpenArtifactCanvasBoards(root, meta.openArtifact.trim())) addUnique(board);
  }
  if (Array.isArray(meta.inPlace)) {
    for (const [idx, item] of meta.inPlace.entries()) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      addUnique({
        id: `inplace-meta-${idx + 1}`,
        label: String(entry.label ?? entry.componentPath ?? `In-place UI ${idx + 1}`),
        kind: 'in-place-ui',
        ...(typeof entry.routeUrl === 'string' ? { routeUrl: entry.routeUrl } : {}),
        ...(typeof entry.componentPath === 'string' ? { componentPath: entry.componentPath } : {}),
        ...(Array.isArray(entry.states) ? { states: entry.states.map(String) } : {}),
        ...(typeof entry.note === 'string' ? { note: entry.note } : {})
      });
    }
  }

  for (const fence of viewFences(body)) {
    let block: ReturnType<typeof parseViewBlock>;
    try { block = parseViewBlock(fence.value); } catch { continue; }
    if (block.type !== 'design-showcase') continue;
    for (const [idx, item] of block.items.entries()) {
      if (block.kind === 'open-artifact' && item.path) {
        const resolved = item.path.startsWith('./') || item.path.startsWith('../')
          ? path.posix.normalize(path.posix.join(baseDirRel, item.path))
          : item.path;
        const canvasBoards = readOpenArtifactCanvasBoards(root, resolved);
        if (canvasBoards.length) {
          for (const b of canvasBoards) addUnique({ ...b, note: item.note ?? b.note });
        } else {
          addUnique({
            id: `${block.id}-${idx + 1}`,
            label: item.label,
            kind: 'open-artifact-board',
            canvasDir: resolved,
            ...(item.note ? { note: item.note } : {})
          });
        }
      } else if (block.kind === 'html-prototypes' && item.path) {
        const resolved = item.path.startsWith('./') || item.path.startsWith('../')
          ? path.posix.normalize(path.posix.join(baseDirRel, item.path))
          : (existsSync(path.resolve(root, baseDirRel, item.path)) ? path.posix.join(baseDirRel, item.path) : item.path);
        addUnique({
          id: `${block.id}-${idx + 1}`,
          label: item.label,
          kind: 'html-prototype',
          filePath: resolved,
          ...(item.states ? { states: item.states } : {}),
          ...(item.note ? { note: item.note } : {})
        });
      } else if (block.kind === 'in-place') {
        addUnique({
          id: `${block.id}-${idx + 1}`,
          label: item.label,
          kind: 'in-place-ui',
          ...(item.routeUrl ? { routeUrl: item.routeUrl } : {}),
          ...(item.componentPath ? { componentPath: item.componentPath } : {}),
          ...(item.states ? { states: item.states } : {}),
          ...(item.note ? { note: item.note } : {})
        });
      }
    }
  }
}

function stripNumericPrefix(slug: string): string {
  return slug.replace(/^\d+[-_.\s]+/, '');
}

function normalizePlanTitle(value: string): string {
  return value.toLowerCase().replace(/[\s\-_:：、，。·—–/()（）[\]【】《》「」"'`]+/g, '');
}

function readOverview(root: string, directory: string): PlanDocEntry | undefined {
  const rel = path.posix.join(directory, 'README.md');
  if (!visiblePlanPath(root, rel)) return;
  try {
    const folder = resolveProjectPath(root, directory);
    if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return;
    const file = path.join(folder, 'README.md');
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
    const { meta, body } = parseFrontmatter(readFileSync(file, 'utf8'));
    return {
      slug: 'README', path: rel, isOverview: true, markdown: body,
      title: typeof meta.title === 'string' ? meta.title : firstHeading(body, 'README'),
    };
  } catch {
    // A missing or unreadable overview must not hide other readable packages.
    return;
  }
}

function boardTargets(board: PlanDesignBoard) {
  return [board.filePath, board.canvasDir, board.componentPath, board.routeUrl, board.registrationPath];
}

function readMarkdownFolder(absDir: string, dirRel: string, subDir: string, includeTasksSummary = false): {
  overview?: PlanDocEntry;
  all: PlanDocEntry[];
  latestMtime: number;
} {
  const folderAbs = path.join(absDir, subDir);
  if (!lstatSync(folderAbs, { throwIfNoEntry: false })?.isDirectory()) {
    return { all: [], latestMtime: 0 };
  }
  const entries = readdirSync(folderAbs, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md') && !entry.name.startsWith('.') && !/^index\.md$/i.test(entry.name) && !isExcluded(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  let overview: PlanDocEntry | undefined;
  const children: PlanDocEntry[] = [];
  let latestMtime = 0;
  for (const entry of entries) {
    const full = path.join(folderAbs, entry.name);
    const md = readFileSync(full, 'utf8');
    const { meta, body } = parseFrontmatter(md);
    const subSlug = path.basename(entry.name, '.md');
    const isOverview = entry.name === 'README.md';
    const title = typeof meta.title === 'string' && meta.title.trim() ? meta.title.trim() : firstHeading(body, subSlug);
    const tasksSummary = includeTasksSummary ? parseTasksSummary(isOverview ? withoutIndexLinks(body, 'tasks') : md) : undefined;
    latestMtime = Math.max(latestMtime, statSync(full).mtimeMs);
    const doc: PlanDocEntry = {
      slug: subSlug,
      title,
      path: slash(path.join(dirRel, subDir, entry.name)),
      markdown: md,
      ...(isOverview ? { isOverview: true } : {}),
      ...(tasksSummary ? { tasksSummary } : {})
    };
    if (isOverview && !overview) overview = doc;
    else children.push(doc);
  }
  const all = [...(overview ? [overview] : []), ...children];
  return { overview, all, latestMtime };
}

function aggregateTasksSummary(docs: readonly PlanDocEntry[]): PlanTasksSummary | undefined {
  let total = 0;
  let done = 0;
  let pending = 0;
  for (const doc of docs) {
    const s = doc.tasksSummary;
    if (!s) continue;
    total += s.total;
    done += s.done;
    pending += s.pending;
  }
  return total > 0 ? { total, done, pending } : undefined;
}

function readPackageDir(root: string, slug: string, dirRel: string, archived: boolean): PlanPackage | null {
  const absDir = resolveProjectPath(root, dirRel, 'plan package');
  const readIf = (relName: string): { path: string; text: string; mtimeMs: number } | undefined => {
    const file = path.join(absDir, relName);
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || isExcluded(relName)) return undefined;
    return { path: slash(path.join(dirRel, relName)), text: readFileSync(file, 'utf8'), mtimeMs: stat.mtimeMs };
  };

  const specsFolder = readMarkdownFolder(absDir, dirRel, 'specs', false);
  const outerSpec = readIf('spec.md') ?? readIf('README.md');
  const specDocs: PlanDocEntry[] = [];
  if (specsFolder.all.length > 0) {
    if (!specsFolder.overview && outerSpec) {
      const parsedOuter = parseFrontmatter(outerSpec.text);
      const outerTitle = typeof parsedOuter.meta.title === 'string' && parsedOuter.meta.title.trim() ? parsedOuter.meta.title.trim() : firstHeading(parsedOuter.body, slug);
      specDocs.push({ slug: 'spec', title: outerTitle, path: outerSpec.path, markdown: outerSpec.text, isOverview: true });
    }
    specDocs.push(...specsFolder.all);
  } else if (outerSpec) {
    const parsedOuter = parseFrontmatter(outerSpec.text);
    const outerTitle = typeof parsedOuter.meta.title === 'string' && parsedOuter.meta.title.trim() ? parsedOuter.meta.title.trim() : firstHeading(parsedOuter.body, slug);
    specDocs.push({ slug: path.basename(outerSpec.path, '.md'), title: outerTitle, path: outerSpec.path, markdown: outerSpec.text, isOverview: true });
  }
  const primarySpecDoc = specDocs[0];


  const tasksFolder = readMarkdownFolder(absDir, dirRel, 'tasks', true);
  const outerTasks = readIf('tasks.md') ?? readIf('plan.md');
  const taskDocs: PlanDocEntry[] = [];
  if (tasksFolder.all.length > 0) {
    if (!tasksFolder.overview && outerTasks) {
      const parsedOuter = parseFrontmatter(outerTasks.text);
      const outerTitle = typeof parsedOuter.meta.title === 'string' && parsedOuter.meta.title.trim() ? parsedOuter.meta.title.trim() : firstHeading(parsedOuter.body, 'tasks');
      const outerSummary = parseTasksSummary(outerTasks.text);
      taskDocs.push({ slug: 'tasks', title: outerTitle, path: outerTasks.path, markdown: outerTasks.text, isOverview: true, ...(outerSummary ? { tasksSummary: outerSummary } : {}) });
    }
    taskDocs.push(...tasksFolder.all);
  } else if (outerTasks) {
    const parsedOuter = parseFrontmatter(outerTasks.text);
    const outerTitle = typeof parsedOuter.meta.title === 'string' && parsedOuter.meta.title.trim() ? parsedOuter.meta.title.trim() : firstHeading(parsedOuter.body, 'tasks');
    const outerSummary = parseTasksSummary(outerTasks.text);
    taskDocs.push({ slug: path.basename(outerTasks.path, '.md'), title: outerTitle, path: outerTasks.path, markdown: outerTasks.text, isOverview: true, ...(outerSummary ? { tasksSummary: outerSummary } : {}) });
  }
  const primaryTaskDoc = taskDocs[0];

  const valFolder = readMarkdownFolder(absDir, dirRel, 'validation', false);
  const outerVal = readIf('validation.md');
  const validationDocs: PlanDocEntry[] = [];
  if (valFolder.all.length > 0) {
    validationDocs.push(...valFolder.all);
  } else if (outerVal) {
    const parsedOuter = parseFrontmatter(outerVal.text);
    const outerTitle = typeof parsedOuter.meta.title === 'string' && parsedOuter.meta.title.trim() ? parsedOuter.meta.title.trim() : firstHeading(parsedOuter.body, 'validation');
    validationDocs.push({ slug: 'validation', title: outerTitle, path: outerVal.path, markdown: outerVal.text, isOverview: true });
  }
  const primaryValDoc = validationDocs[0];

  const validationDirAbs = path.join(absDir, 'validation');
  const validationAssets = existsSync(validationDirAbs) && statSync(validationDirAbs).isDirectory()
    ? discoverValidationAssets(root, path.posix.join(dirRel, 'validation'))
    : [];

  const designOverview = readOverview(root, path.posix.join(dirRel, 'design'));
  const htmlFiles = discoverHtmlFiles(root, dirRel);
  if (!specDocs.length && !taskDocs.length && !validationDocs.length && !htmlFiles.length) return null;

  const primary = primarySpecDoc ?? primaryTaskDoc ?? primaryValDoc;
  const parsed = primary ? parseFrontmatter(primary.markdown) : { meta: {}, body: '' };
  const id = typeof parsed.meta.id === 'string' && parsed.meta.id.trim() ? parsed.meta.id.trim() : slug;
  const title = typeof parsed.meta.title === 'string' && parsed.meta.title.trim() ? parsed.meta.title.trim() : firstHeading(parsed.body, slug);
  const summary = typeof parsed.meta.summary === 'string' && parsed.meta.summary.trim() ? parsed.meta.summary.trim() : firstParagraph(parsed.body);

  const designBoards: PlanDesignBoard[] = htmlFiles.map((filePath, index) => ({
    id: makeBoardId('proto', index, filePath),
    label: path.posix.basename(filePath, path.posix.extname(filePath)).replace(/[-_]+/g, ' '),
    kind: 'html-prototype',
    filePath
  }));

  const findOpenArtifactDirs = (designAbsDir: string): string[] => {
    if (!lstatSync(designAbsDir, { throwIfNoEntry: false })?.isDirectory()) return [];
    const found: string[] = [];
    const seen = new Set<string>();
    const add = (abs: string) => {
      const rel = slash(path.relative(root, abs));
      if (!seen.has(rel)) { seen.add(rel); found.push(rel); }
    };

    // 1. Canonical convention: design/open-artifacts/<artifact-name>/ (or single artifact root directly in design/open-artifacts/)
    const oaRoot = path.join(designAbsDir, 'open-artifacts');
    if (lstatSync(oaRoot, { throwIfNoEntry: false })?.isDirectory()) {
      const isDirectArtifact = existsSync(path.join(oaRoot, 'project'))
        || existsSync(path.join(oaRoot, 'artifact.json'))
        || existsSync(path.join(oaRoot, '.artifact.json'));
      if (isDirectArtifact) {
        add(oaRoot);
      } else {
        for (const entry of readdirSync(oaRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
          if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('.') || OPEN_ARTIFACT_SKIP_DIR.has(entry.name)) continue;
          add(path.join(oaRoot, entry.name));
        }
      }
    }

    // 2. Legacy compatibility: nested Open Artifacts folders placed directly under design/<dir>/ (schema-agnostic)
    const visitLegacy = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('.') || entry.name === 'open-artifacts' || entry.name === 'project' || OPEN_ARTIFACT_SKIP_DIR.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (existsSync(path.join(full, 'project', 'canvas.json')) || existsSync(path.join(full, 'artifact.json')) || existsSync(path.join(full, '.artifact.json'))) {
          add(full);
        } else {
          visitLegacy(full);
        }
      }
    };
    visitLegacy(designAbsDir);
    return found;
  };

  const config = loadProjectConfig(root);
  const oaDir = config.design?.openArtifactDir ?? 'docs/plans';
  const candidateCanvases = [
    ...findOpenArtifactDirs(path.join(absDir, 'design')),
    path.posix.join(oaDir, slug),
  ];
  let oaIndex = 0;
  for (const candidateCanvas of candidateCanvases) {
    const absCandidate = path.resolve(root, candidateCanvas);
    const isLegacyExternal = candidateCanvas === path.posix.join(oaDir, slug);
    if (isLegacyExternal && !existsSync(path.join(absCandidate, 'project', 'canvas.json')) && !existsSync(path.join(absCandidate, 'artifact.json'))) continue;
    const board = readOpenArtifactDirectory(root, candidateCanvas, oaIndex);
    if (board && !designBoards.some((b) => b.canvasDir === board.canvasDir)) {
      designBoards.push(board);
      oaIndex += 1;
    }
  }
  for (const doc of [...specDocs, ...taskDocs]) extractDesignBoardsFromMarkdown(root, doc, designBoards);

  const acceptanceIssues: ContractIssue[] = [];
  const acceptance = parseAcceptanceCriteria(specDocs.length ? specDocs : taskDocs, validationDocs, acceptanceIssues);
  const tasksSummary = aggregateTasksSummary(taskDocs);

  // Finish identity, board discovery and evidence merging before applying presentation order.
  for (const [kind, docs] of [['specs', specDocs], ['tasks', taskDocs], ['validation', validationDocs]] as const) {
    const overview = docs[0];
    if (overview?.isOverview && overview.slug === 'README') {
      const { ordered } = readPlanIndex(overview, kind, docs.slice(1), doc => [doc.path]);
      docs.splice(1, ordered.length, ...ordered);
    }
  }
  const subSpecs = specDocs.slice(1).map(({ slug, title, path, markdown }) => ({ slug, title, path, markdown }));
  const orderedBoards = readPlanIndex(designOverview, 'design', designBoards, boardTargets).ordered;
  const latestMtime = Math.max(
    outerSpec?.mtimeMs ?? 0,
    specsFolder.latestMtime,
    outerTasks?.mtimeMs ?? 0,
    tasksFolder.latestMtime,
    outerVal?.mtimeMs ?? 0,
    valFolder.latestMtime,
    statSync(absDir).mtimeMs
  );
  return {
    id,
    slug,
    title,
    summary,
    status: normalizeStatus(parsed.meta.status, archived),
    mode: subSpecs.length > 0 || taskDocs.length > 1 ? 'multi' : 'package',
    archived,
    updatedAt: new Date(latestMtime).toISOString(),
    rootPath: dirRel,
    ...(primarySpecDoc ? { specMarkdown: primarySpecDoc.markdown, specPath: primarySpecDoc.path } : {}),
    subSpecs,
    specDocs,
    ...(primaryTaskDoc ? { tasksMarkdown: primaryTaskDoc.markdown, tasksPath: primaryTaskDoc.path } : {}),
    taskDocs,
    ...(tasksSummary ? { tasksSummary } : {}),
    ...(primaryValDoc ? { validationMarkdown: primaryValDoc.markdown, validationPath: primaryValDoc.path } : {}),
    validationDocs,
    validationAssets,
    ...(designOverview ? { designOverview } : {}),
    designBoards: orderedBoards,
    acceptance,
    ...(!archived && acceptanceIssues.length ? { acceptanceIssues } : {})
  };
}

export function listPlanPackages(root: string, options: { includeArchived?: boolean } = {}): PlanPackage[] {
  const results: PlanPackage[] = [];
  const seenIds = new Set<string>();
  const pushUnique = (pkg: PlanPackage | null) => {
    if (!pkg || seenIds.has(pkg.id)) return;
    seenIds.add(pkg.id);
    results.push(pkg);
  };

  const scanDir = (relDir: string, archived: boolean) => {
    if (!visiblePlanPath(root, relDir)) return;
    const abs = path.resolve(root, relDir);
    if (!lstatSync(abs, { throwIfNoEntry: false })?.isDirectory()) return;
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || entry.name.startsWith('.') || !entry.isDirectory() || isExcluded(entry.name)) continue;
      if (!archived && entry.name === 'archive') continue;
      pushUnique(readPackageDir(root, entry.name, path.posix.join(relDir, entry.name), archived));
    }
  };

  scanDir('docs/plans', false);
  if (options.includeArchived) scanDir('docs/plans/archive', true);

  return results.sort((a, b) => Number(a.archived) - Number(b.archived) || b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title));
}

// Shared by the HTTP reader, both exports and plan check. Keep CLI/session recency order unchanged.
export function readPlanView(root: string, issues?: ContractIssue[]) {
  const all = listPlanPackages(root, { includeArchived: true });
  const groups = {
    active: readOverview(root, 'docs/plans'),
    archived: readOverview(root, 'docs/plans/archive'),
  };
  const plans: PlanPackage[] = [];
  for (const key of ['active', 'archived'] as const) {
    const entries = all.filter(pkg => pkg.archived === (key === 'archived'));
    const index = readPlanIndex(groups[key], 'plans', entries, pkg => [pkg.rootPath, pkg.specPath, pkg.rootPath + '/specs'], issues);
    plans.push(...index.ordered);
  }
  return { groups, plans };
}

export function findPlanPackage(root: string, ref: string): PlanPackage | null {
  const all = listPlanPackages(root, { includeArchived: true });
  return all.find((item) => item.id === ref || item.slug === ref || item.rootPath === ref) ?? null;
}

export function readLatestVerifySummary(root: string): LatestVerifySummary | null {
  try {
    const file = resolveProjectPath(root, '.lumine/local/verify-receipt.json', 'verify receipt');
    if (!existsSync(file)) return null;
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    if (raw?.schemaVersion !== 1 || typeof raw.ok !== 'boolean' || typeof raw.verifiedAt !== 'string') return null;
    let commandIndex = 0;
    const checks: LatestVerifySummary['checks'] = Array.isArray(raw.checks)
      ? raw.checks.map((c: Record<string, unknown>) => {
          const name = String(c.name ?? '');
          const ok = c.ok === true;
          // Command arguments and local diagnostics do not travel with a shared reader.
          if (name.startsWith('cmd:')) return { name: `cmd:${++commandIndex}`, ok, summary: ok ? 'Passed' : 'Failed' };
          return {
            name, ok,
            ...(c.level === 'info' || c.level === 'warning' ? { level: c.level } : {}),
            summary: String(c.summary ?? '')
          };
        })
      : [];
    return {
      ok: raw.ok,
      commandStatus: raw.commandStatus === 'passed' || raw.commandStatus === 'failed' ||
        raw.commandStatus === 'skipped' || raw.commandStatus === 'not-configured' ? raw.commandStatus : 'unknown',
      verifiedAt: raw.verifiedAt,
      workspaceFingerprint: String(raw.workspaceFingerprint ?? ''),
      changedCodeCount: Number(raw.changedCodeCount ?? 0),
      needsSyncDocs: Array.isArray(raw.needsSyncDocs) ? raw.needsSyncDocs.map(String) : [],
      checks
    };
  } catch {
    return null;
  }
}

export function createPlanPackage(
  root: string,
  slug: string,
  options: { title?: string; mode?: 'package' | 'multi'; locale?: 'zh-CN' | 'en' } = {}
): { path: string; files: string[]; slug: string } {
  if (!isValidPlanSlug(slug)) throw new Error('PLAN_SLUG_INVALID');
  const locale = options.locale ?? loadProjectConfig(root).locale;
  const zh = locale === 'zh-CN';
  const title = options.title?.trim() || slug;

  const dirRel = `docs/plans/${slug}`;
  const absDir = resolveProjectPath(root, dirRel, 'plan package');
  if (existsSync(absDir)) throw new Error(`PLAN_ALREADY_EXISTS:${dirRel}`);
  const archived = `docs/plans/archive/${slug}`;
  if (existsSync(resolveProjectPath(root, archived))) throw new Error(`PLAN_ALREADY_EXISTS:${archived}`);
  mkdirSync(path.join(absDir, 'specs'), { recursive: true });
  mkdirSync(path.join(absDir, 'tasks'), { recursive: true });
  mkdirSync(path.join(absDir, 'design'), { recursive: true });
  mkdirSync(path.join(absDir, 'validation'), { recursive: true });

  const specReadmeRel = `${dirRel}/specs/README.md`;
  const mainSpecName = `${slug}.md`;
  const mainSpecRel = `${dirRel}/specs/${mainSpecName}`;
  const tasksReadmeRel = `${dirRel}/tasks/README.md`;
  const firstTaskName = zh ? `01-${slug}实施任务.md` : `01-${slug}-implementation.md`;
  const firstTaskRel = `${dirRel}/tasks/${firstTaskName}`;
  const valRel = `${dirRel}/validation/README.md`;
  const createdFiles = [specReadmeRel, mainSpecRel, tasksReadmeRel, firstTaskRel, valRel];

  const specReadmeContent = zh ? `---
id: ${slug}
title: ${title}
summary: 方案总纲：明确背景目标、边界范围、模块导航与全局验收标准索引。
status: spec-review
---

# ${title}（总纲）

> [!NOTE]
> **薄总纲约定**：本文件只写全局目标、范围边界与文档导航，具体业务规则与设计详情写在下方模块规格中，不重复抄录正文。

## 规格目录

| 文档 | 职责 |
| --- | --- |
| [${title}](./${mainSpecName}) | 核心需求场景、业务规则、关键技术选型与可观察验收标准 |

## 关联产物

| 文档 | 职责 |
| --- | --- |
| [任务总览](../tasks/README.md) | 分阶段文件级实施蓝图、任务勾选清单与验证命令 |
| [分层验收](../validation/README.md) | 自动化测试、实机运行、知识同步与人工签收记录 |
` : `---
id: ${slug}
title: ${title}
summary: Plan overview covering goals, boundaries, module navigation, and global acceptance index.
status: spec-review
---

# ${title} (Overview)

> [!NOTE]
> **Thin overview rule**: Keep this file concise (goals, boundaries, navigation). Put detailed rules and decisions in the spec document(s) below without duplicating prose.

## Spec Index

| Document | Responsibility |
| --- | --- |
| [${title}](./${mainSpecName}) | User scenarios, rules, key technical choices, and observable ACs |

## Related documents

| Document | Responsibility |
| --- | --- |
| [Tasks Overview](../tasks/README.md) | Phased file-level implementation blueprints, checklists, and verification commands |
| [Layered Acceptance](../validation/README.md) | Automated, runtime, knowledge sync, and human sign-off records |
`;

  const mainSpecContent = zh ? `---
title: ${title}
summary: 明确产品目标、核心业务规则、关键技术选型与可观察验收标准。
---

# ${title}

> [!IMPORTANT]
> **待拍板关键决策**：在进入编码前，请核对本方案的范围边界、核心交互原型（如有）与下方验收标准。

## 目标与范围

说明为谁解决什么问题、包含范围与明确的非目标。

## 场景规则与关键技术选型

可直接在此记录影响体验或数据契约的关键技术选型（推荐用 \`yaml lumine\` 的 \`decision\` / \`comparison\` / \`callout\` 块），并在界面定稿后以相对链接回写原型（例如 \`[概览原型](../design/01-overview.html)\`）。

## 验收标准

### AC-001：核心场景可观察通过

描述前提条件、用户操作与系统可观察结果。
` : `---
title: ${title}
summary: Product goals, core rules, key technical decisions, and observable acceptance criteria.
---

# ${title}

> [!IMPORTANT]
> **Key Decisions Before Coding**: Review scope boundaries, interactive prototypes (if any), and acceptance criteria below before starting implementation.

## Goals & Scope

Describe who benefits, in-scope changes, and explicit non-goals.

## Scenarios, Rules & Key Technical Decisions

Document business rules alongside key technical choices, and link finalized prototypes using relative Markdown links (for example \`[Overview Prototype](../design/01-overview.html)\`).

## Acceptance Criteria

### AC-001: Core observable scenario passes

Describe preconditions, actions, and expected observable results.
`;

  const tasksReadmeContent = zh ? `---
id: ${slug}-tasks
title: ${title}（任务总览）
status: draft
---

# ${title}（任务总览）

> [!NOTE]
> 本文件只汇总实施批次导航与阶段进度；具体文件级变更蓝图与 \`- [ ]\` 勾选清单维护在各任务文件中。后续新增阶段或返修批次时直接平级新增 \`02-<任务名>.md\`。

## 任务目录

| 批次 | 任务文档 | 目标与验证重点 |
| --- | --- | --- |
| 阶段 1 | [${title}实施任务](./${firstTaskName}) | 核心实现、自动化测试、实机验证与 RepoWiki 升格归档 |
` : `---
id: ${slug}-tasks
title: ${title} (Tasks Overview)
status: draft
---

# ${title} (Tasks Overview)

> [!NOTE]
> Keep this file as a batch index; put detailed file-level change blueprints and \`- [ ]\` checklists in each task file. Add \`02-<task-name>.md\` alongside when new phases arise.

## Task Index

| Phase | Task Document | Focus |
| --- | --- | --- |
| Phase 1 | [${title} Implementation](./${firstTaskName}) | Core implementation, automated & live verification, and RepoWiki promotion |
`;

  const firstTaskContent = zh ? `---
title: ${title}实施任务
status: draft
---

# ${title}实施任务

## 目标与范围红线

说明本批次交付边界与严禁越界修改的范围。

> [!WARNING]
> **风险与兼容边界**：列明涉及的公共接口、数据兼容或回退策略。

## 分阶段文件变更（Proposed Changes）

### 阶段 1：核心实现

#### [MODIFY] 目标文件路径
- 说明该文件的具体改动点与不变量约束。

- [ ] 完成核心模块实现与边界处理

### 阶段 2：测试与收尾

- [ ] 补充自动化测试并确认全部通过
- [ ] 按内容类型升格到 \`docs/repowiki/{features,architecture,decisions,guides}/\` 并完成结构复核后再归档本方案包

## 验证计划（Verification Plan）

### 自动化验证
\`\`\`bash
./.lumine/cli verify
\`\`\`

### 实机与人工核验
- 说明需观察的界面、接口或 CLI 实机证据；人工验收项保持 \`pending\` 等待人类签收。
` : `---
title: ${title} Implementation
status: draft
---

# ${title} Implementation

## Goal & Scope Redlines

State what this batch delivers and what must stay untouched.

> [!WARNING]
> **Risk & Compatibility Boundary**: Call out public contracts, migration risks, or rollback steps.

## Proposed Changes

### Phase 1: Core Implementation

#### [MODIFY] path/to/target.ts
- Describe exact changes and invariants.

- [ ] Implement core behavior and edge-case handling

### Phase 2: Tests & Wrap-up

- [ ] Add automated tests and verify all checks pass
- [ ] Promote lasting docs by content type into \`docs/repowiki/{features,architecture,decisions,guides}/\` and complete a structure review before archiving this plan package

## Verification Plan

### Automated Checks
\`\`\`bash
./.lumine/cli verify
\`\`\`

### Runtime & Manual Verification
- List observable UI, API, or CLI checks; keep human acceptance \`pending\` until explicit human sign-off.
`;

  const valContent = zh ? `---
id: ${slug}-validation
title: ${title}（分层验收记录）
status: draft
---

# ${title}（分层验收记录）

> [!NOTE]
> 自动化结果以 \`./.lumine/cli verify\` 回执为准。每个验收项用唯一编号，单独一行。用户可以直接填写，也可以在对话中逐项或整批签收。Agent 只记录用户明确的结论。通过时在对应行写 \`approved\`，证据写“用户已签收”和确认内容。未确认项保留原状，不改写其他层的结果。

## 验收目录

<!-- 在这里按阶段链接专项验收文档。 -->

## 分层验收汇总

| 验收项 | 自动化测试 | 真实运行 | 知识同步 | 人工验收 | 证据说明 |
| --- | --- | --- | --- | --- | --- |
| AC-001 | pending | pending | pending | pending | 待运行 ./.lumine/cli verify |
` : `---
id: ${slug}-validation
title: ${title} (Layered Acceptance Record)
status: draft
---

# ${title} (Layered Acceptance Record)

> [!NOTE]
> Automated results come from \`./.lumine/cli verify\`. Use one row per unique criterion. Users may edit this table or sign off in chat, item by item or together. Record only their explicit decisions. For accepted items use \`approved\` with “approved by user” and what was accepted in the evidence cell. Preserve other items and factual results.

## Validation Index

<!-- Link validation reports here in phase order. -->

## Acceptance Summary

| AC | Automated | Runtime | Knowledge | Human | Evidence |
| --- | --- | --- | --- | --- | --- |
| AC-001 | pending | pending | pending | pending | Pending ./.lumine/cli verify |
`;

  writeFileSync(path.join(absDir, 'specs', 'README.md'), specReadmeContent, 'utf8');
  writeFileSync(path.join(absDir, 'specs', mainSpecName), mainSpecContent, 'utf8');
  writeFileSync(path.join(absDir, 'tasks', 'README.md'), tasksReadmeContent, 'utf8');
  writeFileSync(path.join(absDir, 'tasks', firstTaskName), firstTaskContent, 'utf8');
  writeFileSync(path.join(absDir, 'validation', 'README.md'), valContent, 'utf8');

  return { path: dirRel, files: createdFiles, slug };
}

function archivedSpec(raw: string): string {
  // An empty header ends immediately, even if a later thematic break follows a YAML example.
  if (/^---\r?\n---(?:\r?\n|$)/.test(raw)) return raw;
  const { meta, body } = parseFrontmatter(raw);
  if (!Object.keys(meta).length) return raw;
  const header = raw.slice(0, raw.length - body.length);
  const next = Object.hasOwn(meta, 'status')
    ? header.replace(/^status:(?:[ \t]+["']?[\w-]+["']?)?(?=[ \t]*(?:#.*)?$)/m, 'status: archived')
    : header.replace(/^---(\r?\n)/, '---$1status: archived$1');
  // Leave unconventional YAML untouched. The archive directory defines the displayed status.
  return parseFrontmatter(next).meta.status === 'archived' ? next + body : raw;
}

function replaceArchivedSpec(spec: string, original: string): void {
  const updated = archivedSpec(original);
  if (updated === original) return;
  const stat = lstatSync(spec);
  if (!stat.isFile() || readFileSync(spec, 'utf8') !== original) throw new Error(`PLAN_SPEC_CHANGED:${spec}`);
  const temp = path.join(path.dirname(spec), `.archive-${randomUUID()}.tmp`);
  const fd = openSync(temp, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, updated);
      fchmodSync(fd, stat.mode & 0o777);
    } finally { closeSync(fd); }
    renameSync(temp, spec);
  } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}

export function archivePlanPackage(root: string, ref: string): { from: string; to: string; id: string } {
  const pkg = findPlanPackage(root, ref);
  if (!pkg) throw new Error(`PLAN_NOT_FOUND:${ref}`);
  if (pkg.archived) throw new Error(`PLAN_ALREADY_ARCHIVED:${pkg.id}`);

  const fromAbs = resolveProjectPath(root, pkg.rootPath, 'plan archive source');
  const archiveBase = resolveProjectPath(root, 'docs/plans/archive', 'plan archive directory');
  mkdirSync(archiveBase, { recursive: true });
  if (!lstatSync(archiveBase).isDirectory()) throw new Error('PLAN_ARCHIVE_INVALID:docs/plans/archive');
  const targetName = path.basename(fromAbs);
  const toRel = path.posix.join('docs/plans/archive', targetName);
  const toAbs = resolveProjectPath(root, toRel, 'plan archive destination');
  if (lstatSync(toAbs, { throwIfNoEntry: false })) throw new Error(`PLAN_ARCHIVE_EXISTS:${toRel}`);

  renameSync(fromAbs, toAbs);
  if (pkg.specPath && pkg.specMarkdown) {
    try {
      const spec = resolveProjectPath(toAbs, path.posix.relative(pkg.rootPath, pkg.specPath), 'archived spec');
      replaceArchivedSpec(spec, pkg.specMarkdown);
    } catch (error) {
      try {
        if (lstatSync(fromAbs, { throwIfNoEntry: false })) throw new Error(`PLAN_ALREADY_EXISTS:${pkg.rootPath}`);
        renameSync(toAbs, fromAbs);
      } catch (rollback) {
        throw new AggregateError([error, rollback], `PLAN_ARCHIVE_ROLLBACK_FAILED:${toRel}`);
      }
      throw error;
    }
  }
  return { from: pkg.rootPath, to: toRel, id: pkg.id };
}

export function checkPlanPackages(root: string, targetRef?: string): { ok: boolean; issues: ContractIssue[]; packages: PlanPackage[] } {
  const issues: ContractIssue[] = [];
  const { plans } = readPlanView(root, issues);
  const packages = targetRef
    ? plans.filter(p => p.id === targetRef || p.slug === targetRef || p.rootPath === targetRef).slice(0, 1)
    : plans.filter(p => !p.archived);
  if (targetRef && !packages.length) throw new Error(`PLAN_NOT_FOUND:${targetRef}`);

  for (const pkg of packages) {
    for (const board of pkg.designBoards) {
      if (board.kind === 'html-prototype' && board.filePath) {
        const abs = resolveProjectPath(root, board.filePath, 'html prototype');
        if (!existsSync(abs) || !statSync(abs).isFile() || !readFileSync(abs, 'utf8').trim()) {
          issues.push({ code: 'PLAN_DESIGN_MISSING', path: board.filePath, message: `Missing or empty HTML prototype: ${board.filePath}`, remediation: 'Restore the prototype file or update the design reference.' });
        }
      } else if (board.kind === 'open-artifact-board') {
        if (board.canvasDir) {
          const absDir = resolveProjectPath(root, board.canvasDir, 'open-artifacts directory');
          if (!existsSync(absDir) || !statSync(absDir).isDirectory()) {
            issues.push({ code: 'PLAN_CANVAS_MISSING', path: board.canvasDir, message: `Missing Open Artifacts directory: ${board.canvasDir}`, remediation: 'Ensure the Open Artifacts handoff directory exists in the repository.' });
          } else if ((board.artifactFiles ?? collectOpenArtifactFiles(root, absDir, 1)).length === 0) {
            issues.push({ code: 'PLAN_CANVAS_EMPTY', path: board.canvasDir, message: `Open Artifacts directory has no readable source files: ${board.canvasDir}`, remediation: 'Include the artifact files (excluding local runtime files like .artifact.json and _agent/) in the handoff directory.' });
          }
        } else if (board.filePath) {
          const abs = resolveProjectPath(root, board.filePath, 'open-artifacts file');
          if (!existsSync(abs) || !statSync(abs).isFile()) {
            issues.push({ code: 'PLAN_CANVAS_BOARD_MISSING', path: board.filePath, message: `Missing Open Artifacts file: ${board.filePath}`, remediation: 'Ensure the referenced artifact file is present in the handoff directory.' });
          }
        }
      } else if (board.kind === 'in-place-ui' && board.componentPath) {
        const cleanPath = board.componentPath.split('#')[0];
        const abs = resolveProjectPath(root, cleanPath, 'in-place component');
        if (!existsSync(abs)) {
          issues.push({ code: 'PLAN_INPLACE_MISSING', path: cleanPath, message: `In-place UI component not found: ${cleanPath}`, remediation: 'Verify the component path listed in design-showcase.' });
        }
      }
    }

    readPlanIndex(pkg.designOverview, 'design', pkg.designBoards, boardTargets, issues);
    for (const [kind, group] of [['specs', pkg.specDocs], ['tasks', pkg.taskDocs], ['validation', pkg.validationDocs]] as const) {
      const overview = group.find(d => d.isOverview && d.slug === 'README');
      const { labels } = readPlanIndex(overview, kind, group.filter(d => !d.isOverview), d => [d.path], issues);
      if (group.length < 2) continue;
      for (const doc of group) {
        if (doc.isOverview) continue;
        const stem = stripNumericPrefix(doc.slug);
        const normStem = normalizePlanTitle(stem);
        const normSlug = normalizePlanTitle(doc.slug);
        const normTitle = normalizePlanTitle(doc.title);
        if (normStem && !normTitle.includes(normStem)) {
          issues.push({
            code: 'PLAN_DOC_TITLE_MISMATCH',
            severity: 'warning',
            path: doc.path,
            message: `Tab title "${doc.title}" does not match filename core "${stem}" (${doc.slug}.md).`,
            remediation: 'Align the document H1 so it contains the filename core (tabs display the H1, while the overview links use the directory title).'
          });
        }
        const label = labels.get(doc);
        if (overview && label) {
          const normLabel = normalizePlanTitle(label);
          if (normLabel && normLabel !== normTitle && normLabel !== normSlug && normLabel !== normStem) {
            issues.push({
              code: 'PLAN_DOC_TITLE_MISMATCH',
              severity: 'warning',
              path: overview.path,
              message: `Overview link text "${label}" for ${doc.slug}.md does not match its tab title "${doc.title}" or filename core "${stem}".`,
              remediation: 'Align the overview link text with the target document H1 or filename core so tabs and directory stay consistent.'
            });
          }
        }
      }
    }

    if (pkg.acceptanceIssues) issues.push(...pkg.acceptanceIssues);
  }
  const ok = issues.every((issue) => issue.severity === 'warning');
  return { ok, issues, packages };
}
