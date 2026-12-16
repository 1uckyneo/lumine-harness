import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync, openSync, closeSync, unlinkSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import ignore, { type Ignore } from 'ignore';
import { loadProjectConfig } from '../core/project-config.ts';
import { globalSkillAssetRoots, resolveHarnessRuntimeRoot } from '../core/runtime-layout.ts';
import type { SourceRef, SourceSnapshot, WatchScope, WikiConfig } from './types.ts';

export const hash = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');
export const slash = (value: string): string => value.split(path.sep).join('/');
export const readJson = <T>(file: string, fallback: T): T => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as T : fallback;
export function atomicWrite(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(temp, content, { encoding: 'utf8', mode: 0o600 });
  renameSync(temp, file);
}
export function writeJson(file: string, value: unknown): void { atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`); }
export function inside(root: string, file: string): boolean { const rel = path.relative(root, file); return !rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel); }
export function relativePath(value: string): string {
  if (typeof value !== 'string' || !value || value.includes('\0') || path.isAbsolute(value) || value.includes('\\') || value.split('/').includes('..')) throw new Error('PATH_NOT_RELATIVE');
  return slash(path.normalize(value));
}
export function containedPath(root: string, relative: string, mustExist = true): string {
  const target = path.resolve(root, relativePath(relative));
  if (!inside(path.resolve(root), target)) throw new Error('PATH_OUTSIDE_ROOT');
  let ancestor = target;
  while (!existsSync(ancestor) && ancestor !== path.dirname(ancestor)) ancestor = path.dirname(ancestor);
  if (!inside(realpathSync(root), realpathSync(ancestor))) throw new Error('SYMLINK_OUTSIDE_ROOT');
  if (mustExist && !existsSync(target)) throw new Error('PATH_NOT_FOUND');
  return target;
}
export function wikiConfig(root: string): WikiConfig {
  const config = loadProjectConfig(root);
  const wiki = config.wiki;
  return {
    root: relativePath(wiki?.root ?? 'docs/repowiki'), locale: config.locale === 'zh-CN' ? 'zh-CN' : 'en',
    repositories: config.repositories?.length ? config.repositories.map((repo) => ({ id: repo.id, path: repo.path })) : [{ id: 'root', path: '.' }],
    watchScopes: wiki?.watchScopes ?? [], maxCards: Math.min(30, Math.max(1, wiki?.maxCards ?? 6)),
    maxContextChars: Math.max(1000, wiki?.maxContextChars ?? 12000),
    excludes: ['**/local/**', '**/node_modules/**', '**/.git/**', '**/dist/**', '**/coverage/**', '**/.env*', '**/*secret*', '**/*credential*', '**/*.pem', '**/*.key']
  };
}
export function configFingerprint(root: string): string { return hash(JSON.stringify(wikiConfig(root))); }
const SKIP_COMPONENTS = new Set(['.git', 'node_modules', 'dist', 'coverage', 'target', '.lumine', '.harness', '.lumine-migrations', 'local', '.next', '.nuxt', '.output', '.cache', '.venv']);
const EXCLUDED = /(?:^|\/)(?:docs\/(?:generated|drafts)|plugins\/lumine-harness\/skills|assets\/(?:harness|wiki-reader)|(?:migration|migrations)\/fixtures)(?:\/|$)/;
export function isExcluded(relative: string): boolean {
  const parts = relative.split('/');
  return parts.some((part) => SKIP_COMPONENTS.has(part)) || EXCLUDED.test(relative) || parts.some((part) => /^\.env(?:\.|$)|(?:secret|credential)|\.(?:pem|key|p12|pfx)$/i.test(part));
}
// Reader documents are intentionally visible even when ignored by Git.
// Source snippets and validation attachments have separate, stricter rules.
export function readerDocumentPath(root: string, relative: string): string {
  const file = containedPath(root, relative);
  const real = slash(path.relative(realpathSync(root), realpathSync(file)));
  if (real !== relativePath(relative) || isExcluded(real)) throw new Error('DOCUMENT_EXCLUDED');
  return file;
}
export function repositoryRoot(root: string, config: WikiConfig, repoId: string): string {
  const repo = config.repositories.find((item) => item.id === repoId);
  if (!repo) throw new Error('REPOSITORY_NOT_REGISTERED');
  // A repository may be explicitly registered outside a non-Git parent. Its own realpath is the boundary.
  const absolute = path.resolve(root, repo.path);
  if (!existsSync(absolute) || !statSync(absolute).isDirectory()) throw new Error('REPOSITORY_MISSING');
  return realpathSync(absolute);
}
function hasGitMarker(directory: string): boolean {
  return lstatSync(path.join(directory, '.git'), { throwIfNoEntry: false }) !== undefined;
}

function gitWorkTree(directory: string): string | null {
  for (;;) {
    // A linked worktree or submodule declares its metadata in a .git file.
    if (hasGitMarker(directory)) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return null;
    directory = parent;
  }
}

class SourceIgnoreRules {
  readonly gitRoot: string | null;
  private decisions = new Map<string, boolean>();
  private nonGitMatchers = new Map<string, Ignore | null>();
  private gitRootVerified = false;

  constructor(private readonly root: string) {
    this.gitRoot = gitWorkTree(root);
  }

  check(paths: readonly string[]): void {
    const pending = [...new Set(paths)].filter((relative) => relative !== '.' && !this.decisions.has(relative));
    if (!pending.length) return;
    if (!this.gitRoot) {
      for (const relative of pending) this.decisions.set(relative, this.matchesNonGitRules(relative));
      return;
    }

    // Git hooks may carry another repository's index, worktree, or pathspec settings.
    // Keep normal global ignore configuration but always inspect our own worktree.
    const env = { ...process.env };
    for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_CEILING_DIRECTORIES',
      'GIT_LITERAL_PATHSPECS', 'GIT_GLOB_PATHSPECS', 'GIT_NOGLOB_PATHSPECS', 'GIT_ICASE_PATHSPECS']) delete env[key];
    env.LC_ALL = 'C';
    const options = { cwd: this.gitRoot, env, encoding: 'utf8' as const, timeout: 20_000, maxBuffer: 8 * 1024 * 1024 };
    if (!this.gitRootVerified) {
      const tree = spawnSync('git', ['rev-parse', '--show-toplevel'], options);
      // A broken nested .git directory must not fall back to the parent's ignore rules.
      if (tree.error || tree.status !== 0 || path.resolve(tree.stdout.replace(/\r?\n$/, '')) !== this.gitRoot) throw new Error('SOURCE_GIT_IGNORE_FAILED');
      this.gitRootVerified = true;
    }

    const prefix = slash(path.relative(this.gitRoot, this.root));
    for (let offset = 0; offset < pending.length; offset += 512) {
      const batch = pending.slice(offset, offset + 512);
      // Keep a literal ./ prefix so names beginning with ":" cannot be pathspec magic.
      const inputs = batch.map((relative) => `./${prefix ? `${prefix}/` : ''}${relative}`);
      const result = spawnSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], {
        ...options, input: inputs.join('\0') + '\0'
      });
      if (result.error || (result.status !== 0 && result.status !== 1) || /(?:^|\n)warning: unable to access /i.test(result.stderr)) {
        throw new Error('SOURCE_GIT_IGNORE_FAILED');
      }
      const ignored = new Set(result.stdout.split('\0').filter(Boolean));
      if ((result.status === 0) !== Boolean(ignored.size) || [...ignored].some((item) => !inputs.includes(item))) throw new Error('SOURCE_GIT_IGNORE_FAILED');
      batch.forEach((relative, index) => this.decisions.set(relative, ignored.has(inputs[index])));
    }
  }

  ignores(relative: string): boolean {
    this.check([relative]);
    return this.decisions.get(relative) ?? false;
  }

  private matchesNonGitRules(relative: string): boolean {
    const segments = relative.replace(/\/$/, '').split('/');
    for (let depth = 0; depth < segments.length; depth++) {
      const file = path.join(this.root, ...segments.slice(0, depth), '.gitignore');
      let matcher = this.nonGitMatchers.get(file);
      if (matcher === undefined) {
        const info = lstatSync(file, { throwIfNoEntry: false });
        matcher = info?.isFile() ? ignore().add(readFileSync(file, 'utf8')) : null;
        this.nonGitMatchers.set(file, matcher);
      }
      const local = segments.slice(depth).join('/') + (relative.endsWith('/') ? '/' : '');
      if (matcher?.ignores(local)) return true;
    }
    return false;
  }
}
function belongsToNestedRepository(root: string, config: WikiConfig, repoId: string, relative: string): boolean {
  const repo = config.repositories.find((entry) => entry.id === repoId);
  if (!repo) return false;
  const base = path.resolve(root, repo.path), target = path.resolve(base, relative);
  return config.repositories.some((entry) => entry.id !== repoId && path.resolve(root, entry.path) !== base && inside(base, path.resolve(root, entry.path)) && inside(path.resolve(root, entry.path), target));
}
function sourceLocation(root: string, config: WikiConfig, repoId: string, relative: string, repoRoot: string, rules: SourceIgnoreRules) {
  relative = relativePath(relative);
  const checkPath = (candidate: string): void => {
    if (isExcluded(candidate) || (config.repositories.find((repo) => repo.id === repoId)?.path === '.' && (candidate === config.root || candidate.startsWith(`${config.root}/`)))) throw new Error('SOURCE_EXCLUDED');
    if (belongsToNestedRepository(root, config, repoId, candidate)) throw new Error('SOURCE_BELONGS_TO_OTHER_REPOSITORY');
  };
  checkPath(relative);
  const file = containedPath(repoRoot, relative);
  const realFile = realpathSync(file), isDirectory = statSync(file).isDirectory();
  const real = slash(path.relative(repoRoot, realFile)) || '.';
  if (real !== relative) checkPath(real);
  for (const absolute of new Set([file, realFile])) {
    if (gitWorkTree(isDirectory ? absolute : path.dirname(absolute)) !== rules.gitRoot) throw new Error('SOURCE_BELONGS_TO_OTHER_REPOSITORY');
  }
  const paths = [...new Set([relative, real])].map((candidate) => isDirectory && candidate !== '.' ? `${candidate}/` : candidate);
  return { file: realFile, paths };
}

function checkedSourceLocation(location: ReturnType<typeof sourceLocation>, rules: SourceIgnoreRules): string {
  rules.check(location.paths);
  if (location.paths.some((relative) => rules.ignores(relative))) throw new Error('SOURCE_GITIGNORED');
  return location.file;
}

export type SourceIgnoreCache = Map<string, SourceIgnoreRules>;

export function sourcePath(root: string, config: WikiConfig, repoId: string, relative: string, ignoreCache?: SourceIgnoreCache): string {
  const repoRoot = repositoryRoot(root, config, repoId);
  let rules = ignoreCache?.get(repoRoot);
  if (!rules) {
    rules = new SourceIgnoreRules(repoRoot);
    ignoreCache?.set(repoRoot, rules);
  }
  return checkedSourceLocation(sourceLocation(root, config, repoId, relative, repoRoot, rules), rules);
}

export function warmSourcePaths(
  root: string,
  config: WikiConfig,
  sources: readonly Pick<SourceRef, 'repoId' | 'path'>[],
  ignoreCache: SourceIgnoreCache
): void {
  const byRules = new Map<SourceIgnoreRules, string[]>();
  for (const source of sources) {
    try {
      const repoRoot = repositoryRoot(root, config, source.repoId);
      let rules = ignoreCache.get(repoRoot);
      if (!rules) {
        rules = new SourceIgnoreRules(repoRoot);
        ignoreCache.set(repoRoot, rules);
      }
      const location = sourceLocation(root, config, source.repoId, source.path, repoRoot, rules);
      let paths = byRules.get(rules);
      if (!paths) { paths = []; byRules.set(rules, paths); }
      paths.push(...location.paths);
    } catch {
      // Individual sourcePath calls still report the exact validation error.
    }
  }
  for (const [rules, paths] of byRules) rules.check(paths);
}
export interface SymbolLocation { startLine: number; endLine: number; symbolLine: number; symbolHash: string }
function sliceSymbolHash(lines: string[], startIndex: number, endIndex: number): string {
  return hash(lines.slice(startIndex, endIndex + 1).map((line) => line.trimEnd()).join('\n'));
}
function escapeRegExp(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function leadingCommentStart(lines: string[], symbolIndex: number): number {
  let start = symbolIndex;
  const minIndex = Math.max(0, symbolIndex - 10);
  while (start > minIndex) {
    const prev = lines[start - 1].trim();
    if (!prev) break;
    if (/^(?:\/\/|#|\/\*|\*|\*\/|@[A-Za-z_]|\[[^\]]+\])/.test(prev)) { start--; continue; }
    break;
  }
  return start;
}
function findBraceBlockEnd(lines: string[], startIndex: number, maxSpan = 180): number {
  const limit = Math.min(lines.length - 1, startIndex + maxSpan - 1);
  let depth = 0, seenOpen = false;
  for (let index = startIndex; index <= limit; index++) {
    const stripped = lines[index].replace(/\/\/.*$/, '').replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '');
    for (const ch of stripped) {
      if (ch === '{') { depth++; seenOpen = true; }
      else if (ch === '}') depth--;
    }
    if (seenOpen && depth <= 0) return index;
    if (!seenOpen && index > startIndex + 4 && /;\s*$/.test(stripped)) return index;
  }
  return seenOpen ? limit : Math.min(lines.length - 1, startIndex + 24);
}
function findIndentBlockEnd(lines: string[], startIndex: number, maxSpan = 180): number {
  const limit = Math.min(lines.length - 1, startIndex + maxSpan - 1);
  const baseIndent = lines[startIndex].match(/^(\s*)/)?.[1].length ?? 0;
  let lastNonEmpty = startIndex;
  for (let index = startIndex + 1; index <= limit; index++) {
    const line = lines[index];
    if (!line.trim()) continue;
    const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
    if (indent <= baseIndent && !/^\s*(?:elif|else|except|finally)\b/.test(line)) break;
    lastNonEmpty = index;
  }
  return lastNonEmpty;
}
function findMarkdownSectionEnd(lines: string[], startIndex: number, maxSpan = 180): number {
  const level = lines[startIndex].match(/^(#{1,6})\s/)?.[1].length ?? 6;
  const limit = Math.min(lines.length - 1, startIndex + maxSpan - 1);
  for (let index = startIndex + 1; index <= limit; index++) {
    const heading = lines[index].match(/^(#{1,6})\s/);
    if (heading && heading[1].length <= level) return index - 1;
  }
  return limit;
}
export function locateSourceSymbol(content: string, filePath: string, symbol: string): SymbolLocation | null {
  const raw = symbol.trim();
  if (!raw || raw.length > 200) return null;
  const lines = content.split('\n');
  const ext = path.extname(filePath).toLowerCase();
  const dot = raw.lastIndexOf('.');
  const qualifier = dot > 0 ? raw.slice(0, dot).trim() : '';
  const leaf = dot > 0 ? raw.slice(dot + 1).trim() : raw;
  if (!leaf) return null;
  const qEsc = qualifier ? escapeRegExp(qualifier) : '';
  const nEsc = escapeRegExp(leaf);

  const matchInRange = (patterns: RegExp[], from = 0, to = lines.length - 1): number => {
    for (const pattern of patterns) {
      for (let index = from; index <= to; index++) if (pattern.test(lines[index])) return index;
    }
    return -1;
  };

  if (ext === '.md' || ext === '.mdx') {
    const idx = matchInRange([
      new RegExp(`^#{1,6}\\s+.*\\{#${escapeRegExp(raw)}\\}\\s*$`),
      new RegExp(`^#{1,6}\\s+.*${escapeRegExp(raw)}`, 'i'),
    ]);
    if (idx < 0) return null;
    const end = findMarkdownSectionEnd(lines, idx);
    return { startLine: idx + 1, endLine: end + 1, symbolLine: idx + 1, symbolHash: sliceSymbolHash(lines, idx, end) };
  }

  let scanFrom = 0, scanTo = lines.length - 1;
  if (ext === '.vue' || ext === '.svelte') {
    const scriptStart = lines.findIndex((line) => /<script\b/i.test(line));
    const scriptEnd = scriptStart >= 0 ? lines.findIndex((line, i) => i > scriptStart && /<\/script>/i.test(line)) : -1;
    if (scriptStart >= 0 && scriptEnd > scriptStart) { scanFrom = scriptStart + 1; scanTo = scriptEnd - 1; }
  }

  let matchIndex = -1;
  if (ext === '.go') {
    const patterns: RegExp[] = [];
    if (qualifier) {
      patterns.push(new RegExp(`^\\s*func\\s+\\([^)]*\\*?${qEsc}\\b[^)]*\\)\\s+${nEsc}\\s*(?:\\[[^\\]]*\\])?\\s*\\(`));
    }
    patterns.push(
      new RegExp(`^\\s*func\\s+(?:\\([^)]*\\)\\s+)?${nEsc}\\s*(?:\\[[^\\]]*\\])?\\s*\\(`),
      new RegExp(`^\\s*type\\s+${nEsc}\\b`),
      new RegExp(`^\\s*(?:var|const)\\s+${nEsc}\\b`)
    );
    matchIndex = matchInRange(patterns);
    if (matchIndex < 0) return null;
    const start = leadingCommentStart(lines, matchIndex);
    const end = findBraceBlockEnd(lines, matchIndex);
    return { startLine: start + 1, endLine: Math.max(start + 1, end + 1), symbolLine: matchIndex + 1, symbolHash: sliceSymbolHash(lines, start, Math.max(start, end)) };
  }

  if (ext === '.py') {
    let from = 0, to = lines.length - 1;
    if (qualifier) {
      const cls = matchInRange([new RegExp(`^\\s*class\\s+${qEsc}\\b`)]);
      if (cls >= 0) { from = cls; to = findIndentBlockEnd(lines, cls, 1000); }
    }
    matchIndex = matchInRange([
      new RegExp(`^\\s*(?:async\\s+)?def\\s+${nEsc}\\s*\\(`),
      new RegExp(`^\\s*class\\s+${nEsc}\\b`),
      new RegExp(`^\\s*${nEsc}\\s*(?::[^=]+)?=`)
    ], from, to);
    if (matchIndex < 0) return null;
    const start = leadingCommentStart(lines, matchIndex);
    const end = findIndentBlockEnd(lines, matchIndex);
    return { startLine: start + 1, endLine: Math.max(start + 1, end + 1), symbolLine: matchIndex + 1, symbolHash: sliceSymbolHash(lines, start, Math.max(start, end)) };
  }

  if (ext === '.rs') {
    let from = 0, to = lines.length - 1;
    if (qualifier) {
      const implIdx = matchInRange([new RegExp(`^\\s*impl(?:<[^>]+>)?\\s+(?:[^{]*\\s+for\\s+)?${qEsc}\\b`)]);
      if (implIdx >= 0) { from = implIdx; to = findBraceBlockEnd(lines, implIdx, 1000); }
    }
    matchIndex = matchInRange([
      new RegExp(`^\\s*(?:pub(?:\\([^)]*\\))?\\s+)?(?:async\\s+)?(?:unsafe\\s+)?fn\\s+${nEsc}\\b`),
      new RegExp(`^\\s*(?:pub(?:\\([^)]*\\))?\\s+)?(?:struct|enum|trait|type|const|static|mod)\\s+${nEsc}\\b`),
      new RegExp(`^\\s*impl(?:<[^>]+>)?\\s+(?:[^{]*\\s+for\\s+)?${nEsc}\\b`)
    ], from, to);
    if (matchIndex < 0) return null;
    const start = leadingCommentStart(lines, matchIndex);
    const end = findBraceBlockEnd(lines, matchIndex);
    return { startLine: start + 1, endLine: Math.max(start + 1, end + 1), symbolLine: matchIndex + 1, symbolHash: sliceSymbolHash(lines, start, Math.max(start, end)) };
  }

  if (['.java', '.kt', '.kts', '.cs'].includes(ext)) {
    let from = 0, to = lines.length - 1;
    if (qualifier) {
      const cls = matchInRange([new RegExp(`^\\s*(?:public|private|protected|internal|static|final|abstract|sealed|data|open|\\s)*(?:class|interface|enum|record|object|struct)\\s+${qEsc}\\b`)]);
      if (cls >= 0) { from = cls; to = findBraceBlockEnd(lines, cls, 1000); }
    }
    matchIndex = matchInRange([
      new RegExp(`^\\s*(?:public|private|protected|internal|static|final|abstract|sealed|data|open|\\s)*(?:class|interface|enum|record|object|struct)\\s+${nEsc}\\b`),
      new RegExp(`^\\s*(?:public|private|protected|internal|static|final|abstract|override|suspend|async|\\s)+(?:fun\\s+|[\\w<>\\[\\]?.,\\s]+\\s+)${nEsc}\\s*\\(`)
    ], from, to);
    if (matchIndex < 0) return null;
    const start = leadingCommentStart(lines, matchIndex);
    const end = findBraceBlockEnd(lines, matchIndex);
    return { startLine: start + 1, endLine: Math.max(start + 1, end + 1), symbolLine: matchIndex + 1, symbolHash: sliceSymbolHash(lines, start, Math.max(start, end)) };
  }

  // TS / JS / TSX / JSX / Vue / Svelte / Generic fallback
  let from = scanFrom, to = scanTo;
  if (qualifier) {
    const cls = matchInRange([
      new RegExp(`^\\s*(?:export\\s+(?:default\\s+)?)?(?:abstract\\s+)?(?:class|interface)\\s+${qEsc}\\b`),
      new RegExp(`^\\s*(?:export\\s+)?(?:const|let|var)\\s+${qEsc}\\b`)
    ], scanFrom, scanTo);
    if (cls >= 0) { from = cls; to = findBraceBlockEnd(lines, cls, 1000); }
  }
  const tsPatterns = [
    new RegExp(`^\\s*(?:export\\s+(?:default\\s+)?)?(?:declare\\s+)?(?:async\\s+)?function\\s*\\*?\\s*${nEsc}\\b`),
    new RegExp(`^\\s*(?:export\\s+(?:default\\s+)?)?(?:declare\\s+)?(?:abstract\\s+)?(?:class|interface|type|enum)\\s+${nEsc}\\b`),
    new RegExp(`^\\s*(?:export\\s+)?(?:const|let|var)\\s+${nEsc}\\b\\s*(?::|=)`),
    new RegExp(`^\\s*(?:public|private|protected|static|readonly|override|async|get|set|\\s)*${nEsc}\\s*(?:<[^>]+>)?\\s*\\([^)]*\\)\\s*(?::[^{;]+)?\\{`),
    new RegExp(`^\\s*['"]?${nEsc}['"]?\\s*:\\s*(?:async\\s+)?(?:function|\\(|[a-zA-Z_$][\\w$]*\\s*=>)`)
  ];
  matchIndex = matchInRange(tsPatterns, from, to);
  if (matchIndex < 0 && (from !== 0 || to !== lines.length - 1)) matchIndex = matchInRange(tsPatterns, 0, lines.length - 1);
  if (matchIndex < 0) return null;
  const start = leadingCommentStart(lines, matchIndex);
  const end = findBraceBlockEnd(lines, matchIndex);
  return { startLine: start + 1, endLine: Math.max(start + 1, end + 1), symbolLine: matchIndex + 1, symbolHash: sliceSymbolHash(lines, start, Math.max(start, end)) };
}

export function readSource(root: string, config: WikiConfig, source: SourceRef): { text: string; fingerprint: string; startLine: number; endLine: number; totalLines: number; resolvedSymbol?: string; resolvedSymbolLine?: number; symbolMissing?: boolean } {
  const file = sourcePath(root, config, source.repoId, source.path);
  if (!statSync(file).isFile() || statSync(file).size > 2_000_000) throw new Error('SOURCE_TOO_LARGE_OR_NOT_FILE');
  const full = readFileSync(file, 'utf8');
  if (full.includes('\0')) throw new Error('SOURCE_NOT_TEXT');
  const lines = full.split('\n');
  let start: number, end: number;
  let resolvedSymbol: string | undefined, resolvedSymbolLine: number | undefined, symbolMissing: boolean | undefined;
  if (source.startLine !== undefined) {
    start = Math.max(1, source.startLine);
    end = Math.min(lines.length, source.endLine ?? Math.min(lines.length, start + 199));
  } else if (source.symbol) {
    const located = locateSourceSymbol(full, source.path, source.symbol);
    if (located) {
      start = located.startLine;
      end = Math.min(lines.length, source.endLine ?? located.endLine);
      resolvedSymbol = source.symbol;
      resolvedSymbolLine = located.symbolLine;
    } else {
      start = 1;
      end = Math.min(lines.length, 200);
      symbolMissing = true;
    }
  } else {
    start = 1;
    end = Math.min(lines.length, source.endLine ?? Math.min(lines.length, 200));
  }
  if (end < start || end - start > 2000) throw new Error('SOURCE_RANGE_INVALID');
  return {
    text: lines.slice(start - 1, end).join('\n'),
    fingerprint: hash(full),
    startLine: start,
    endLine: end,
    totalLines: lines.length,
    ...(resolvedSymbol ? { resolvedSymbol, resolvedSymbolLine } : {}),
    ...(symbolMissing ? { symbolMissing: true } : {})
  };
}
export function walkFiles(root: string, relative = '.', limit = 40000, omit: (relative: string) => boolean = () => false): string[] {
  const repoRoot = realpathSync(root);
  return walkSourceFiles(repoRoot, relative, limit, omit, new SourceIgnoreRules(repoRoot));
}

function walkSourceFiles(root: string, relative: string, limit: number, omit: (relative: string) => boolean, rules: SourceIgnoreRules): string[] {
  relative = relativePath(relative);
  if (relative !== '.' && (isExcluded(relative) || omit(relative))) return [];
  let start: string;
  try { start = containedPath(root, relative); } catch { return []; }
  const info = lstatSync(start);
  if ((!info.isDirectory() && !info.isFile()) || realpathSync(start) !== start || gitWorkTree(info.isDirectory() ? start : path.dirname(start)) !== rules.gitRoot) return [];

  const found: string[] = [];
  let level = [{ relative, directory: info.isDirectory() }];
  while (level.length) {
    const nextLevel: typeof level = [];
    const ignorePath = (entry: (typeof level)[number]) => entry.directory && entry.relative !== '.' ? `${entry.relative}/` : entry.relative;
    rules.check(level.map(ignorePath));
    for (const entry of level) {
      if (rules.ignores(ignorePath(entry))) continue;
      if (!entry.directory) {
        if (found.length >= limit) throw new Error('SOURCE_SCAN_LIMIT_EXCEEDED');
        found.push(entry.relative);
        continue;
      }
      const directory = path.join(root, entry.relative);
      for (const child of readdirSync(directory, { withFileTypes: true })) {
        if (!child.isFile() && !child.isDirectory()) continue;
        const relative = entry.relative === '.' ? child.name : `${entry.relative}/${child.name}`;
        if (isExcluded(relative) || omit(relative)) continue;
        if (child.isDirectory() && hasGitMarker(path.join(directory, child.name))) continue;
        nextLevel.push({ relative, directory: child.isDirectory() });
      }
    }
    level = nextLevel;
  }
  return found.sort();
}

const snapshotIgnoreRules = new WeakMap<Map<string, SourceSnapshot>, Map<string, SourceIgnoreRules>>();

/** The optional cache belongs to one scan/prepare operation, never to a process-wide index. */
export function snapshotSources(root: string, sources: SourceRef[], scopes: WatchScope[], cache = new Map<string, SourceSnapshot>()): SourceSnapshot {
  const config = wikiConfig(root), prefix = `${path.resolve(root)}\0`;
  let rulesByRepository = snapshotIgnoreRules.get(cache);
  if (!rulesByRepository) { rulesByRepository = new Map(); snapshotIgnoreRules.set(cache, rulesByRepository); }
  const rulesFor = (repoRoot: string): SourceIgnoreRules => {
    let rules = rulesByRepository.get(repoRoot);
    if (!rules) { rules = new SourceIgnoreRules(repoRoot); rulesByRepository.set(repoRoot, rules); }
    return rules;
  };
  const fingerprints: Record<string, string | null> = {}, files: Record<string, string> = {}, scopeFingerprints: Record<string, string> = {}, missing: string[] = [];
  const includes = (parent: string, child: string) => parent === '.' || child === parent || child.startsWith(`${parent}/`);
  const digest = (repoId: string, relative: string, file: string): string => {
    const identity = `${repoId}:${relative}`, key = `${prefix}file:${identity}`;
    const saved = cache.get(key)?.fingerprints[identity];
    if (typeof saved === 'string') return saved;
    const value = hash(readFileSync(file));
    cache.set(key, { fingerprints: { [identity]: value }, files: {}, scopeFingerprints: {}, missing: [] });
    return value;
  };
  const captureScope = (scope: WatchScope): SourceSnapshot => {
    const identity = `${scope.repoId}:${scope.path}`;
    let relative: string;
    try { relative = relativePath(scope.path); }
    catch { return { fingerprints: {}, files: {}, scopeFingerprints: { [identity]: 'missing' }, missing: [identity] }; }
    const scopePrefix = `${prefix}scope:${scope.repoId}:`, cacheKey = `${scopePrefix}${relative}`;
    const saved = cache.get(cacheKey);
    if (saved) return saved;
    const result: SourceSnapshot = { fingerprints: {}, files: {}, scopeFingerprints: {}, missing: [] };
    try {
      const repoRoot = repositoryRoot(root, config, scope.repoId);
      const rules = rulesFor(repoRoot);
      checkedSourceLocation(sourceLocation(root, config, scope.repoId, relative, repoRoot, rules), rules);
      const available = [...cache].flatMap(([key, snapshot]) => key.startsWith(scopePrefix) && !snapshot.missing.length
        ? [{ relative: key.slice(scopePrefix.length), snapshot }] : []);
      const ancestor = available.find((entry) => includes(entry.relative, relative));
      const entries: Record<string, string> = {};
      if (ancestor) {
        // Existence/exclusion was checked above: an absent child of a valid parent is not an empty valid scope.
        for (const [file, fingerprint] of Object.entries(ancestor.snapshot.files)) {
          const local = file.slice(scope.repoId.length + 1);
          if (includes(relative, local)) entries[local] = fingerprint;
        }
      } else {
        // Reuse whole captured subtrees even if a narrower page was prepared before its parent.
        const descendants = available.filter((entry) => includes(relative, entry.relative))
          .sort((a, b) => a.relative.length - b.relative.length)
          .filter((entry, index, all) => !all.slice(0, index).some((parent) => includes(parent.relative, entry.relative)));
        for (const entry of descendants) for (const [file, fingerprint] of Object.entries(entry.snapshot.files)) entries[file.slice(scope.repoId.length + 1)] = fingerprint;
        const omit = (file: string) => descendants.some((entry) => includes(entry.relative, file))
          || belongsToNestedRepository(root, config, scope.repoId, file)
          || (config.repositories.find((entry) => entry.id === scope.repoId)?.path === '.' && (file === config.root || file.startsWith(`${config.root}/`)));
        for (const file of walkSourceFiles(repoRoot, relative, 40000, omit, rules)) {
          let absolute: string;
          try { absolute = checkedSourceLocation(sourceLocation(root, config, scope.repoId, file, repoRoot, rules), rules); }
          catch (error) { if (error instanceof Error && error.message === 'SOURCE_GIT_IGNORE_FAILED') throw error; continue; }
          const info = statSync(absolute);
          entries[file] = info.size > 2_000_000 ? `large:${info.size}:${info.mtimeMs}` : digest(scope.repoId, file, absolute);
        }
      }
      if (Object.keys(entries).length > 40000) throw new Error('SOURCE_SCAN_LIMIT_EXCEEDED');
      // Keep fingerprints independent of cache hits, subtree order and directory iteration order.
      const ordered = Object.fromEntries(Object.keys(entries).sort().map((file) => [file, entries[file]]));
      result.files = Object.fromEntries(Object.entries(ordered).map(([file, fingerprint]) => [`${scope.repoId}:${file}`, fingerprint]));
      result.scopeFingerprints[`${scope.repoId}:${relative}`] = hash(JSON.stringify(ordered));
    } catch (error) {
      if (error instanceof Error && ['SOURCE_SCAN_LIMIT_EXCEEDED', 'SOURCE_GIT_IGNORE_FAILED'].includes(error.message)) throw error;
      result.scopeFingerprints[`${scope.repoId}:${relative}`] = 'missing'; result.missing.push(`${scope.repoId}:${relative}`);
    }
    cache.set(cacheKey, result); return result;
  };
  const allScopes = [...new Map(scopes.map((scope) => [`${scope.repoId}:${scope.path}`, scope])).values()];
  // Capture wider scopes first within a call; callers can still request child-before-parent across calls.
  for (const scope of [...allScopes].sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.length - b.path.length)) captureScope(scope);
  for (const scope of allScopes) {
    const snapshot = captureScope(scope), key = `${scope.repoId}:${scope.path}`;
    scopeFingerprints[key] = Object.values(snapshot.scopeFingerprints)[0];
    Object.assign(files, snapshot.files);
    if (snapshot.missing.length) missing.push(key);
  }
  const exact = new Map<SourceIgnoreRules, { source: SourceRef; location: ReturnType<typeof sourceLocation> }[]>();
  for (const source of sources) {
    const key = `${source.repoId}:${source.path}`;
    try {
      const repoRoot = repositoryRoot(root, config, source.repoId), rules = rulesFor(repoRoot);
      const location = sourceLocation(root, config, source.repoId, source.path, repoRoot, rules);
      let entries = exact.get(rules);
      if (!entries) { entries = []; exact.set(rules, entries); }
      entries.push({ source, location });
    } catch { fingerprints[key] = null; missing.push(key); }
  }
  for (const [rules, entries] of exact) {
    rules.check(entries.flatMap(({ location }) => location.paths));
    for (const { source, location } of entries) {
      const key = `${source.repoId}:${source.path}`;
      try { fingerprints[key] = digest(source.repoId, relativePath(source.path), checkedSourceLocation(location, rules)); }
      catch { fingerprints[key] = null; missing.push(key); }
    }
  }
  return { fingerprints, scopeFingerprints, files, missing: [...new Set(missing)] };
}
export function withWikiLock<T>(root: string, callback: () => T): T {
  const directory = containedPath(root, '.lumine/local/wiki', false); mkdirSync(directory, { recursive: true });
  const file = path.join(directory, 'write.lock');
  let descriptor: number;
  try { descriptor = openSync(file, 'wx', 0o600); }
  catch { throw new Error('WIKI_WRITE_LOCKED: inspect the owning process before removing .lumine/local/wiki/write.lock'); }
  writeFileSync(descriptor, JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }));
  try { return callback(); } finally { closeSync(descriptor); unlinkSync(file); }
}

/** Resolves the static HTML workbench assets directory, supporting externalized Skill/Plugin sharing so business repos stay <1 MB. */
export function resolveWikiReaderDir(root: string, runtimeUrl?: string): string {
  const candidates: string[] = [path.join(root, '.lumine/wiki-reader')];
  if (process.env.LUMINE_READER_DIR?.trim()) candidates.push(path.resolve(process.env.LUMINE_READER_DIR.trim()));
  try {
    const hintPath = path.join(root, '.lumine/local/reader-source.json');
    if (existsSync(hintPath)) {
      const hint = JSON.parse(readFileSync(hintPath, 'utf8')) as { readerDir?: unknown; path?: unknown };
      const hintDir = typeof hint.readerDir === 'string' && hint.readerDir.trim()
        ? hint.readerDir.trim()
        : typeof hint.path === 'string' && hint.path.trim()
          ? hint.path.trim()
          : '';
      if (hintDir) candidates.push(path.resolve(hintDir));
    }
  } catch { /* ignore unreadable local hint */ }
  if (runtimeUrl) {
    try {
      const runtime = resolveHarnessRuntimeRoot(runtimeUrl);
      candidates.push(path.join(runtime, 'wiki-reader'), path.join(runtime, '..', 'wiki-reader'));
    } catch { /* ignore */ }
  }
  for (const assets of globalSkillAssetRoots()) candidates.push(path.join(assets, 'wiki-reader'));
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'index.html'))) return dir;
  }
  throw new Error('WIKI_READER_ASSETS_MISSING');
}
