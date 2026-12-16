import { gitPrefix, workingChanges, parseGitChanges, runGit } from '../core/git-changes.ts';
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { inspectKnowledge } from './engine.ts';
import { inferDocumentPillars, moduleKeyFor } from './blueprint.ts';
import { isExcluded, locateSourceSymbol, repositoryRoot, wikiConfig } from './files.ts';
import { evaluateDocFreshness, readWikiLock } from './lockfile.ts';
import type { ChangeLensDocEntry, ChangeLensDriftDoc, ChangeLensReport, ChangeLensSymbolEntry, ChangeLensUncoveredModule, WikiConfig } from './types.ts';

const CODE_EXT = /\.(?:ts|tsx|js|jsx|mjs|cjs|vue|svelte|go|py|rs|java|kt|kts|cs)$/i;
const TECH_CONFIG_FILE = /(?:^|\/)(?:package\.json|pnpm-workspace\.yaml|go\.mod|pyproject\.toml|Cargo\.toml|Dockerfile|docker-compose[^/]*\.ya?ml|Makefile|tsconfig\.json|\.env\.example|\.lumine\/project\.json)$/i;

/** Extracts top-level / exported declaration names from common languages for fast symbol-level diffing. */
export function extractFileSymbols(content: string, filePath: string): Set<string> {
  const symbols = new Set<string>();
  const ext = path.extname(filePath).toLowerCase();
  const lines = content.split('\n');
  for (const line of lines) {
    if (ext === '.go') {
      const fn = /^\s*func\s+(?:\([^)]*\)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]*\])?\s*\(/.exec(line);
      if (fn) symbols.add(fn[1]);
      const tp = /^\s*type\s+([A-Za-z_][A-Za-z0-9_]*)\b/.exec(line);
      if (tp) symbols.add(tp[1]);
    } else if (ext === '.py') {
      const m = /^(?:async\s+)?(?:def|class)\s+([A-Za-z_][A-Za-z0-9_]*)\b/.exec(line);
      if (m) symbols.add(m[1]);
    } else if (ext === '.rs') {
      const m = /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?(?:fn|struct|enum|trait|type)\s+([A-Za-z_][A-Za-z0-9_]*)\b/.exec(line);
      if (m) symbols.add(m[1]);
    } else {
      const tsFn = /^\s*(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:async\s+)?(?:function\s*\*?|class|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/.exec(line);
      if (tsFn) symbols.add(tsFn[1]);
      const tsConst = /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/.exec(line);
      if (tsConst) symbols.add(tsConst[1]);
    }
  }
  return symbols;
}

function normalizeText(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

function detectPulledRange(repoRoot: string): { available: boolean; origSha?: string; headSha?: string; label?: string } {
  const headSha = runGit(repoRoot, ['rev-parse', '--verify', '--quiet', 'HEAD'])?.trim();
  const origSha = runGit(repoRoot, ['rev-parse', '--verify', '--quiet', 'ORIG_HEAD'])?.trim();
  if (!headSha || !origSha || headSha === origSha) return { available: false };
  return { available: true, origSha, headSha, label: `${origSha.slice(0, 7)}..${headSha.slice(0, 7)}` };
}

function collectRepoChanges(
  repoRoot: string,
  repoId: string,
  range?: string
): {
  mode: 'working' | 'commits';
  rangeLabel: string;
  baseRef: string;
  endRef: string;
  hasPulledRange: boolean;
  pulledRangeLabel?: string;
  fallbackNote?: string;
  files: ChangeLensReport['changedFiles'] | null;
} {
  const prefix = gitPrefix(repoRoot);
  if (prefix === null) return { mode: 'working', rangeLabel: 'non-git', baseRef: 'HEAD', endRef: 'HEAD', hasPulledRange: false, files: null };

  const pulled = detectPulledRange(repoRoot);
  const visible = (file: { path: string }) => !isExcluded(file.path);
  if (!range || range === 'working') {
    const files = workingChanges(repoRoot, repoId, prefix)?.filter(visible);
    if (!files || files.length || range === 'working') {
      return {
        mode: 'working',
        rangeLabel: 'working tree vs HEAD',
        baseRef: 'HEAD',
        endRef: 'WORKING',
        hasPulledRange: pulled.available,
        pulledRangeLabel: pulled.label,
        ...(!files ? { fallbackNote: 'git-status-unavailable' } : {}),
        files: files ?? null
      };
    }
  }

  let effectiveRange = range && range !== 'working' ? range : 'HEAD~1..HEAD';
  let fallbackNote: string | undefined;
  if (effectiveRange === 'pulled') {
    if (pulled.available) {
      effectiveRange = 'ORIG_HEAD..HEAD';
    } else {
      return {
        mode: 'commits',
        rangeLabel: 'ORIG_HEAD..HEAD',
        baseRef: 'HEAD',
        endRef: 'HEAD',
        hasPulledRange: false,
        fallbackNote: 'no-orig-head',
        files: null
      };
    }
  }

  let baseRef = effectiveRange.includes('..') ? effectiveRange.split('..')[0] : 'HEAD~1';
  let endRef = effectiveRange.includes('..') ? (effectiveRange.split('..')[1] || 'HEAD') : 'HEAD';
  let rangeLabel = effectiveRange;
  let diffOut = runGit(repoRoot, ['diff', '--relative', '--name-status', '-z', '--end-of-options', effectiveRange, '--']);

  if (diffOut === null) {
    // Shallow clone or short history fallback: compare oldest reachable commit to HEAD instead of failing
    const revList = (runGit(repoRoot, ['rev-list', '--max-count=100', 'HEAD']) ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (revList.length >= 2) {
      const oldest = revList[revList.length - 1];
      diffOut = runGit(repoRoot, ['diff', '--relative', '--name-status', '-z', `${oldest}..HEAD`, '--']);
      baseRef = oldest;
      endRef = 'HEAD';
      rangeLabel = `${oldest.slice(0, 7)}..HEAD`;
      fallbackNote = `shallow:${revList.length}`;
    } else {
      diffOut = runGit(repoRoot, ['diff-tree', '--no-commit-id', '--relative', '--name-status', '-z', '-r', '--root', 'HEAD']);
      baseRef = '';
      endRef = 'HEAD';
      rangeLabel = 'HEAD (initial)';
      fallbackNote = 'single-commit';
    }
  }
  const files = diffOut === null ? null : parseGitChanges(diffOut, repoId, 'diff').filter(visible);
  return {
    mode: 'commits',
    rangeLabel,
    baseRef,
    endRef,
    hasPulledRange: pulled.available,
    pulledRangeLabel: pulled.label,
    fallbackNote: files ? fallbackNote : 'git-diff-unavailable',
    files
  };
}

export function analyzeChangeLens(root: string, options: { range?: string } = {}): ChangeLensReport {
  const config: WikiConfig = wikiConfig(root);
  const { documents } = inspectKnowledge(root, ['wiki']);
  const lock = readWikiLock(root);

  const allChanged: ChangeLensReport['changedFiles'] = [];
  const unavailableRepositories: string[] = [];
  const repoMeta = new Map<string, {
    repoRoot: string;
    baseRef: string;
    endRef: string;
    mode: 'working' | 'commits';
    rangeLabel: string;
    hasPulledRange: boolean;
    pulledRangeLabel?: string;
    fallbackNote?: string;
  }>();

  for (const repo of config.repositories) {
    let repoRoot: string;
    try { repoRoot = repositoryRoot(root, config, repo.id); } catch {
      unavailableRepositories.push(repo.id);
      continue;
    }
    const collected = collectRepoChanges(repoRoot, repo.id, options.range);
    repoMeta.set(repo.id, {
      repoRoot,
      baseRef: collected.baseRef,
      endRef: collected.endRef,
      mode: collected.mode,
      rangeLabel: collected.rangeLabel,
      hasPulledRange: collected.hasPulledRange,
      pulledRangeLabel: collected.pulledRangeLabel,
      fallbackNote: collected.fallbackNote,
    });
    if (collected.files) allChanged.push(...collected.files);
    else unavailableRepositories.push(repo.id);
  }

  const allRepoMeta = [...repoMeta.values()];
  const primaryMeta = [...repoMeta].find(([id]) => !unavailableRepositories.includes(id))?.[1] ?? allRepoMeta[0];
  const mode = primaryMeta?.mode ?? 'working';
  const rangeLabel = primaryMeta?.rangeLabel ?? 'non-git';
  const hasPulledRange = allRepoMeta.some((m) => m.hasPulledRange);
  const pulledRangeLabel = allRepoMeta.find((m) => m.pulledRangeLabel)?.pulledRangeLabel;
  const fallbackNote = primaryMeta?.fallbackNote;
  const projectPath = (file: { repoId: string; path: string }) =>
    path.posix.join(config.repositories.find((repo) => repo.id === file.repoId)?.path ?? '.', file.path);
  const changedWikiPaths = new Set(allChanged.map(projectPath).filter((p) => p.startsWith(`${config.root}/`) && p.endsWith('.md')));

  // Build symbol anchors map from all Wiki documents
  const symbolAnchors = new Map<string, Array<{ documentId: string; documentTitle: string; sourceId: string }>>();
  for (const doc of documents) {
    for (const src of doc.sources) {
      if (!src.symbol) continue;
      const key = `${src.repoId}:${src.path}#${src.symbol}`;
      const list = symbolAnchors.get(key) ?? [];
      list.push({ documentId: doc.id, documentTitle: doc.title, sourceId: src.id });
      symbolAnchors.set(key, list);
    }
  }

  // Extract symbol-level diffs for changed code files (bounded to 80 files for sub-second speed)
  const changedSymbols: ChangeLensSymbolEntry[] = [];
  const modifiedSymbolsByFile = new Map<string, string[]>();
  const codeFiles = allChanged.filter((f) => CODE_EXT.test(f.path)).slice(0, 80);

  for (const file of codeFiles) {
    const meta = repoMeta.get(file.repoId);
    if (!meta) continue;
    // Missing or oversized sources can only support a file-level finding.
    let afterText: string | null = '';
    if (file.status !== 'deleted') {
      if (meta.mode === 'commits') {
        afterText = runGit(meta.repoRoot, ['show', '--end-of-options', `${meta.endRef}:./${file.path}`]);
      } else {
        const abs = path.resolve(meta.repoRoot, file.path);
        try {
          const stat = lstatSync(abs);
          if (!stat.isFile() || stat.size > 1_000_000) continue;
          afterText = readFileSync(abs, 'utf8');
        } catch { continue; }
      }
    }
    let beforeText = file.status !== 'added' && meta.baseRef
      ? runGit(meta.repoRoot, ['show', '--end-of-options', `${meta.baseRef}:./${file.path}`])
      : '';

    if (beforeText === null || afterText === null || beforeText.length > 1_000_000 || afterText.length > 1_000_000) continue;
    beforeText = normalizeText(beforeText);
    afterText = normalizeText(afterText);
    const beforeSyms = beforeText ? extractFileSymbols(beforeText, file.path) : new Set<string>();
    const afterSyms = afterText ? extractFileSymbols(afterText, file.path) : new Set<string>();

    const recordSym = (symbol: string, change: 'added' | 'modified' | 'removed') => {
      const anchoredIn = symbolAnchors.get(`${file.repoId}:${file.path}#${symbol}`) ?? [];
      changedSymbols.push({ repoId: file.repoId, path: file.path, symbol, change, anchoredIn });
      const fileKey = `${file.repoId}:${file.path}`;
      const arr = modifiedSymbolsByFile.get(fileKey) ?? [];
      arr.push(symbol);
      modifiedSymbolsByFile.set(fileKey, arr);
    };

    for (const sym of afterSyms) {
      if (!beforeSyms.has(sym)) recordSym(sym, 'added');
    }
    for (const sym of beforeSyms) {
      if (!afterSyms.has(sym)) recordSym(sym, 'removed');
    }
    // Check anchored symbols present in both before & after for body modifications
    for (const sym of afterSyms) {
      if (!beforeSyms.has(sym)) continue;
      const anchoredKey = `${file.repoId}:${file.path}#${sym}`;
      if (!symbolAnchors.has(anchoredKey)) continue;
      const before = locateSourceSymbol(beforeText, file.path, sym);
      const after = locateSourceSymbol(afterText, file.path, sym);
      if (before && after && before.symbolHash !== after.symbolHash) recordSym(sym, 'modified');
    }
  }

  // Sort symbols: anchored symbols first, then added/modified/removed
  changedSymbols.sort((a, b) => b.anchoredIn.length - a.anchoredIn.length || a.path.localeCompare(b.path) || a.symbol.localeCompare(b.symbol));

  // Map changed code files to affected Wiki pages
  const within = (scopeRepo: string, scopePath: string, fileRepo: string, filePath: string) =>
    scopeRepo === fileRepo && (scopePath === '.' || scopePath === filePath || filePath.startsWith(`${scopePath.replace(/\/$/, '')}/`));

  const affectedDocuments: ChangeLensDocEntry[] = [];
  const coveredChangedFiles = new Set<string>();

  for (const doc of documents) {
    const matchedFiles: string[] = [];
    const modifiedSymbols: string[] = [];
    for (const file of allChanged) {
      if (projectPath(file).startsWith(`${config.root}/`)) continue;
      const hitSource = doc.sources.some((s) => within(s.repoId, s.path, file.repoId, file.path));
      const hitWatch = doc.watchScopes.some((w) => within(w.repoId, w.path, file.repoId, file.path));
      if (hitSource || hitWatch) {
        const key = `${file.repoId}:${file.path}`;
        matchedFiles.push(key);
        coveredChangedFiles.add(key);
        for (const sym of modifiedSymbolsByFile.get(key) ?? []) {
          if (!modifiedSymbols.includes(sym)) modifiedSymbols.push(sym);
        }
      }
    }
    if (!matchedFiles.length) continue;
    // A matching fingerprint or an edited page cannot prove semantic accuracy.
    affectedDocuments.push({
      id: doc.id,
      title: doc.title,
      path: doc.path,
      pillars: doc.pillars?.length ? doc.pillars : inferDocumentPillars(doc).strong,
      syncStatus: 'needs-review',
      documentChanged: changedWikiPaths.has(doc.path),
      freshness: doc.freshness,
      matchedFiles: [...new Set(matchedFiles)],
      modifiedSymbols
    });
  }
  affectedDocuments.sort((a, b) => b.matchedFiles.length - a.matchedFiles.length);

  // Global lockfile drift detection (catches hand-written pushes across any number of commits even when working tree is clean)
  const fileCache = new Map<string, { text: string; fileHash: string } | null>();
  const baselineDriftDocs: ChangeLensDriftDoc[] = [];
  for (const doc of documents) {
    if (doc.freshness !== 'stale' && doc.freshness !== 'missing-source') continue;
    const evaluation = evaluateDocFreshness(root, config, doc, lock, fileCache);
    baselineDriftDocs.push({
      id: doc.id,
      title: doc.title,
      path: doc.path,
      pillars: doc.pillars?.length ? doc.pillars : inferDocumentPillars(doc).strong,
      freshness: doc.freshness,
      staleSources: evaluation.staleSources,
    });
  }

  const techAndConfigChanges = allChanged
    .filter((f) => TECH_CONFIG_FILE.test(f.path))
    .map(({ repoId, path: filePath, status }) => ({ repoId, path: filePath, status }));

  const unmappedEntries = allChanged
    .filter((f) => f.status !== 'deleted' && CODE_EXT.test(f.path) && !projectPath(f).startsWith(`${config.root}/`) && !coveredChangedFiles.has(`${f.repoId}:${f.path}`))
    .filter((f) => !/(?:^|\/)(?:tests?|__tests__|fixtures)\//i.test(f.path));
  const unmappedFiles = unmappedEntries.map(({ repoId, path: filePath }) => ({ repoId, path: filePath }));

  const uncoveredMap = new Map<string, ChangeLensUncoveredModule>();
  for (const entry of unmappedEntries) {
    const mod = moduleKeyFor(entry.path);
    if (!mod || mod === '.') continue;
    const key = `${entry.repoId}:${mod}`;
    let bucket = uncoveredMap.get(key);
    if (!bucket) {
      bucket = { repoId: entry.repoId, module: mod, fileCount: 0, addedCount: 0, files: [] };
      uncoveredMap.set(key, bucket);
    }
    bucket.fileCount++;
    if (entry.status === 'added') bucket.addedCount++;
    if (bucket.files.length < 12) bucket.files.push(entry.path);
  }
  const uncoveredModules = [...uncoveredMap.values()]
    .filter((m) => m.fileCount >= 2 || m.addedCount >= 1)
    .sort((a, b) => b.addedCount - a.addedCount || b.fileCount - a.fileCount || a.module.localeCompare(b.module))
    .slice(0, 20);

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    rangeLabel,
    mode,
    hasPulledRange,
    ...(pulledRangeLabel ? { pulledRangeLabel } : {}),
    ...(fallbackNote ? { fallbackNote } : {}),
    unavailableRepositories,
    changedFiles: allChanged,
    affectedDocuments,
    baselineDriftDocs,
    changedSymbols: changedSymbols.slice(0, 120),
    techAndConfigChanges,
    unmappedFiles: unmappedFiles.slice(0, 60),
    uncoveredModules,
    summary: {
      changedFiles: allChanged.length,
      affectedDocs: affectedDocuments.length,
      needsSyncDocs: affectedDocuments.length,
      baselineDriftDocs: baselineDriftDocs.length,
      changedSymbols: changedSymbols.length,
      unmappedFiles: unmappedFiles.length,
      uncoveredModules: uncoveredModules.length
    }
  };
}
