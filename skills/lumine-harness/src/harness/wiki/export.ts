import { projectReader } from './reader-assets.ts';
import { documentRepoId, findSourceRef } from './references.ts';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadProjectConfig, resolveProjectPath } from '../core/project-config.ts';
import { parseFrontmatter, readPlanView, readLatestVerifySummary } from '../core/plans-manager.ts';
import { auditKnowledge, inspectKnowledge, mapKnowledge, relatedDocuments, relatedKnowledge } from './engine.ts';
import { readerBlueprint } from './blueprint.ts';
import { analyzeChangeLens } from './change-lens.ts';
import { EXPLAINER_CSP, readExplainer, wrapHtmlFragment } from './explainers.ts';
import { hash, inside, readerDocumentPath, isExcluded, readSource, slash, walkFiles, warmSourcePaths, wikiConfig, type SourceIgnoreCache } from './files.ts';
import { highlightCode, sourceLanguage } from './highlight.ts';
import { marked } from '../vendor/marked.ts';
import { deterministicSourceId, parseDocument, parseSourceSpecifier, readDocumentAliases, visitViewSources } from './documents.ts';
import { lockSourceKey, readWikiLock } from './lockfile.ts';
import { lumineFenceKind, parseViewBlock, viewFences, viewMarkdownText } from './view-blocks.ts';
import type { KnowledgeDocument, SourceRef } from './types.ts';

export interface WikiExportOptions {
  offline?: boolean;
  includeSources?: boolean;
  includeHistory?: boolean;
  assetsRoot?: string;
}

export interface WikiExportResult {
  outDir: string;
  exportedAt: string;
  snapshotId: string;
  documents: number;
  sources: number;
  explainers: number;
  plans: number;
  totalBytes: number;
}

function copyTree(from: string, to: string, include?: (name: string) => boolean): void {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (include && !include(entry.name)) continue;
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst);
    else if (entry.isFile()) copyFileSync(src, dst);
  }
}

function directoryBytes(directory: string): number {
  let total = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) total += directoryBytes(full);
    else if (entry.isFile()) total += statSync(full).size;
  }
  return total;
}

function writeJsonFile(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value)}\n`, 'utf8');
}

function buildStaticHtml(template: string, locale: string): string {
  return template
    .replace(/<html\b([^>]*)>/i, `<html lang="${locale}" data-lumine-mode="static">`)
    .replace(/(href|src)="\/(favicon-16\.svg|favicon-32\.svg|styles\.css|reader\.css|reader\.js)"/g, '$1="./$2"');
}

// Collect only links rendered by the plan reader, never examples in code spans or comments.
function planSources(markdown: string, repoId: string): SourceRef[] {
  const sources: SourceRef[] = [];
  const collect = (href: string, title?: string, symbol?: string) => {
    try {
      const spec = parseSourceSpecifier(decodeURI(href), repoId, symbol);
      if (spec) sources.push({ id: deterministicSourceId(spec), ...spec, title: title?.trim().slice(0, 280) });
    } catch { /* malformed link */ }
  };
  const body = parseFrontmatter(markdown).body.trim();
  marked.walkTokens(marked.lexer(body), token => {
    // The reader flattens image alt text, so do not descend into its inline tokens.
    if (token.type === 'image') token.tokens = [];
    if (token.type === 'link' && token.href.startsWith('source://')) collect(token.href);
    if (token.type !== 'code' || lumineFenceKind(token.lang ?? '') !== 'view') return;
    let block: ReturnType<typeof parseViewBlock>;
    try { block = parseViewBlock(token.text); } catch { return; }
    visitViewSources(block, collect);
    if (block.type === 'design-showcase') {
      for (const item of block.items) if (item.componentPath) collect(item.componentPath, item.label);
    }
  });
  return sources;
}

export async function exportWikiSite(root: string, outDir: string, options: WikiExportOptions = {}): Promise<WikiExportResult> {
  if (!outDir || !outDir.trim()) throw new Error('EXPORT_OUT_REQUIRED');
  const resolvedOut = path.resolve(outDir);
  const resolvedRoot = path.resolve(root);
  if (resolvedOut === resolvedRoot || inside(path.join(resolvedRoot, '.git'), resolvedOut) || inside(path.join(resolvedRoot, '.lumine'), resolvedOut)) {
    throw new Error('PATH_OUTSIDE_ROOT');
  }
  const bundle = options.assetsRoot ? undefined : projectReader(root);
  const assets = options.assetsRoot ?? bundle!.dir;
  const copyResources = (out: string, include: (name: string) => boolean) => {
    if (!bundle) return copyTree(assets, out, include);
    for (const name of bundle.files.keys()) {
      if (!include(name.split('/')[0])) continue;
      const destination = path.join(out, name);
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, bundle.read(name));
    }
  };
  if (inside(assets, resolvedOut)) throw new Error('PATH_OUTSIDE_ROOT');
  if (options.offline) {
    if (existsSync(resolvedOut)) throw new Error('EXPORT_OUT_EXISTS');
    if (!existsSync(path.join(assets, 'reader-offline.js'))) throw new Error('WIKI_READER_ASSETS_MISSING');
  }
  const config = wikiConfig(root);
  const project = loadProjectConfig(root);
  const includeSources = options.includeSources !== false;
  const includeHistory = options.includeHistory === true;
  const lock = readWikiLock(root);

  const markerPath = path.join(root, '.lumine/root.json');
  const marker = existsSync(markerPath) ? JSON.parse(readFileSync(markerPath, 'utf8')) as { projectId?: unknown } : {};
  const projectId = typeof marker.projectId === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(marker.projectId) ? marker.projectId : null;

  const primary = inspectKnowledge(root, ['wiki', 'spec', 'plan'], { includeHistoricalWiki: includeHistory });
  const allDocs = primary.documents;
  const map = mapKnowledge(root);
  const audit = auditKnowledge(root);
  const aliases = readDocumentAliases(root);
  const lens = analyzeChangeLens(root);
  const { plans, groups } = readPlanView(root);
  const latestVerify = readLatestVerifySummary(root);

  const exportedAt = new Date().toISOString();
  const snapshotId = hash(JSON.stringify(allDocs.map((d) => [d.id, d.revision, d.freshness]))).slice(0, 12);

  // Both targets use the exact same logical paths. The offline reader
  // looks up payloads in a classic script instead of fetching file:// URLs.
  const offline: Record<string, unknown> | null = options.offline ? Object.create(null) : null;
  const saveJson = (rel: string, value: unknown) => {
    if (offline) offline[rel] = value;
    else writeJsonFile(path.join(resolvedOut, rel), value);
  };
  const saveHtml = (rel: string, html: string) => {
    if (offline) {
      // srcdoc keeps the iframe sandbox. Meta CSP can't express sandbox or frame-ancestors.
      const policy = EXPLAINER_CSP.split('; ').filter(rule => !/^(sandbox|frame-ancestors)\b/.test(rule)).join('; ');
      offline[rel] = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">` + html.replace(/^\s*<!doctype html>/i, '');
    } else {
      const dst = path.join(resolvedOut, rel);
      mkdirSync(path.dirname(dst), { recursive: true });
      writeFileSync(dst, html, 'utf8');
    }
  };
  const rawIndex = bundle ? bundle.read('index.html').toString('utf8') : readFileSync(path.join(assets, 'index.html'), 'utf8');
  let index = buildStaticHtml(rawIndex, config.locale);
  if (offline) {
    // Reserve a fresh directory. Never prune an existing Downloads folder.
    mkdirSync(path.dirname(resolvedOut), { recursive: true });
    mkdirSync(resolvedOut, { mode: 0o700 });
    const target = path.join(resolvedOut, 'assets');
    const resources = new Set(['fonts', 'styles.css', 'reader.css', 'reader-offline.js', 'brand.svg',
      'favicon-16.svg', 'favicon-32.svg', 'reader.js.LEGAL.txt', 'THIRD-PARTY-LICENSES.txt']);
    copyResources(target, name => resources.has(name));
    index = index.replaceAll('href="./', 'href="./assets/')
      .replace('<script type="module" src="./reader.js"></script>',
        '<script defer src="./assets/content.js"></script>\n  <script defer src="./assets/reader-offline.js"></script>')
      .replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' file: 'unsafe-inline'; style-src 'self' file: 'unsafe-inline'; img-src 'self' file: data: blob:; font-src 'self' file: data:; frame-src 'self' blob:; base-uri 'none'; form-action 'none'">`);
  } else {
    for (const sub of ['data', 'explainers', 'previews', 'plan-assets', 'chunks', 'fonts']) {
      const target = path.join(resolvedOut, sub);
      if (existsSync(target)) rmSync(target, { recursive: true, force: true });
    }
    copyResources(resolvedOut, name => !['index.html', 'manifest.json', 'reader-offline.js'].includes(name));
  }

  const documentFiles: Record<string, string> = {};
  const explainerFiles: Record<string, string> = {};
  const searchIndex: {
    id: string; title: string; summary: string; type: string; collection: string; status: string;
    freshness: string; repositories: string[]; tags: string[]; aliases: string[];
    editorialRole?: string; normativeScope?: string; text: string;
    sections: { id: string; title: string; text: string }[];
  }[] = [];

  let exportedSources = 0;
  let exportedExplainers = 0;
  const defaultRepoId = config.repositories[0]?.id ?? 'project';

  const directSourceFiles: Record<string, string> = {};
  const sourceIndex: { repoId: string; path: string; symbol?: string; startLine: number; endLine: number; payload: string }[] = [];
  const saveSource = async (ignoreCache: SourceIgnoreCache, source: SourceRef, srcRel: string, docId: string, observedAt: string | null, lockedDoc?: typeof lock.documents[string]) => {
    const excerpt = readSource(root, config, source, ignoreCache);
    const repository = config.repositories.find((item) => item.id === source.repoId);
    const sourceRelative = repository ? slash(path.join(repository.path, source.path)) : source.path;
    const completeMarkdown = /\.md$/i.test(source.path) && excerpt.startLine === 1 && excerpt.endLine === excerpt.totalLines;
    let parsed: ReturnType<typeof parseDocument> | null = null;
    if (completeMarkdown) {
      try { parsed = parseDocument(excerpt.text, sourceRelative, 'validation'); } catch { /* ignore */ }
    }
    const title = source.title ?? parsed?.title;
    let highlighted: Awaited<ReturnType<typeof highlightCode>> | undefined;
    if (!completeMarkdown && excerpt.text.length <= 100_000) {
      try { highlighted = await highlightCode(excerpt.text, sourceLanguage(source.path)); } catch { /* ignore */ }
    }
    saveJson(srcRel, {
      source,
      ...excerpt,
      title,
      highlighted,
      ...(parsed ? { markdown: { body: parsed.body, sections: parsed.sections, title: parsed.title, path: sourceRelative, referenceFrom: `${docId}#source:${source.id}` } } : {}),
      baselineFingerprint: lockedDoc?.sources[lockSourceKey(source)]?.fileHash ?? lockedDoc?.sources[`${source.repoId}:${source.path}`]?.fileHash ?? null,
      observedAt,
      readAt: exportedAt
    });
    sourceIndex.push({ repoId: source.repoId, path: source.path, symbol: source.symbol, startLine: excerpt.startLine, endLine: excerpt.endLine, payload: srcRel });
    exportedSources++;
  };

  const planDocs = [...Object.values(groups), ...plans.flatMap(pkg =>
    [...pkg.specDocs, pkg.designOverview, ...pkg.taskDocs, ...pkg.validationDocs])].filter(doc => doc !== undefined);
  if (includeSources) {
    for (const doc of planDocs) {
      const refs = planSources(doc.markdown, defaultRepoId);
      const ignoreCache: SourceIgnoreCache = new Map();
      warmSourcePaths(root, config, refs, ignoreCache);
      for (const source of refs) {
        const anchor = source.symbol ?? (source.startLine ? `L${source.startLine}${source.endLine ? '-L' + source.endLine : ''}` : '');
        const key = JSON.stringify([source.repoId, source.path, anchor]);
        if (directSourceFiles[key]) continue;
        const rel = `data/sources/plan-${hash(key).slice(0, 24)}.json`;
        try {
          await saveSource(ignoreCache, source, rel, doc.path, null);
          directSourceFiles[key] = rel;
        } catch { /* Same exclusions and missing-file behavior as Wiki sources. */ }
      }
    }
  }

  for (const doc of allDocs) {
    const docHash = hash(doc.id).slice(0, 20);
    const docRel = `data/documents/${docHash}.json`;
    documentFiles[doc.id] = docRel;

    let related: { id: string; relations: unknown[]; placement?: unknown } = { id: doc.id, relations: [] };
    if (doc.collection !== 'validation') {
      // The live relation index excludes historical articles, even when the export includes them.
      try {
        related = includeHistory ? relatedKnowledge(root, doc.id) : relatedDocuments(doc, allDocs, aliases);
      } catch { /* optional */ }
    }

    const sourceFiles: Record<string, string> = {};
    const viewSymbols: { sourceId: string; symbol: string }[] = [];

    // Export zero-ceremony inline ```html lumine blocks
    for (const inline of (doc as KnowledgeDocument).inlineHtmlBlocks ?? []) {
      try {
        const { html } = readExplainer(root, doc.id, `inline:${inline.id}`, doc as KnowledgeDocument);
        const rel = `explainers/${docHash}/${inline.id}.html`;
        saveHtml(rel, html);
        explainerFiles[`${doc.id}:inline:${inline.id}`] = rel;
        explainerFiles[`${doc.id}:${inline.id}`] = rel;
        exportedExplainers++;
      } catch { /* ignore */ }
    }

    for (const fence of viewFences(doc.body)) {
      try {
        const block = parseViewBlock(fence.value);
        visitViewSources(block, (sourceId, _title, symbol) => {
          if (symbol) viewSymbols.push({ sourceId, symbol });
        });
        if (block.type === 'explainer') {
          try {
            const { html } = readExplainer(root, doc.id, block.asset, doc as KnowledgeDocument);
            const safeName = block.asset.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/\.html$/i, '');
            const rel = `explainers/${docHash}/${safeName}.html`;
            saveHtml(rel, html);
            explainerFiles[`${doc.id}:${block.asset}`] = rel;
            exportedExplainers++;
          } catch { /* ignore */ }
        }
      } catch { /* ignore */ }
    }

    if (includeSources && doc.sources.length) {
      const lockedDoc = doc.collection === 'wiki' ? lock.documents[doc.id] : undefined;
      const requests: { key: string; source: SourceRef }[] = doc.sources.map((source) => ({ key: source.id, source }));
      for (const item of viewSymbols) {
        const parsedSpec = parseSourceSpecifier(item.sourceId, documentRepoId(doc.repositories, defaultRepoId), item.symbol);
        const baseSource = doc.sources.find((s) => s.id === item.sourceId)
          ?? (parsedSpec ? findSourceRef(doc.sources, parsedSpec) ?? findSourceRef(doc.sources, { ...parsedSpec, symbol: undefined }) : undefined);
        if (!baseSource || baseSource.startLine !== undefined) continue;
        const key = `${baseSource.id}#${item.symbol}`;
        if (!requests.some((r) => r.key === key)) {
          requests.push({ key, source: { ...baseSource, symbol: item.symbol } });
        }
      }

      // Batch Git decisions per article only. readSource still checks containment for every file.
      const ignoreCache: SourceIgnoreCache = new Map();
      warmSourcePaths(root, config, requests.map(req => req.source), ignoreCache);
      for (const req of requests) {
        try {
          const srcRel = `data/sources/${docHash}-${hash(req.key).slice(0, 16)}.json`;
          await saveSource(ignoreCache, req.source, srcRel, doc.id, doc.checkedAt, lockedDoc);
          sourceFiles[req.key] = srcRel;
        } catch {
          // Excluded, gitignored, or missing sources are never leaked into static exports.
        }
      }
    }

    saveJson(docRel, {
      ...doc,
      canonicalReference: doc.id,
      related,
      sourceFiles
    });

    const wikiDoc = doc as KnowledgeDocument;
    searchIndex.push({
      id: doc.id,
      title: doc.title,
      summary: doc.summary,
      type: doc.type,
      collection: doc.collection,
      status: doc.status,
      freshness: doc.freshness,
      repositories: doc.repositories,
      tags: doc.tags,
      aliases: doc.aliases,
      ...(doc.editorialRole ? { editorialRole: doc.editorialRole } : {}),
      ...(doc.normativeScope ? { normativeScope: doc.normativeScope } : {}),
      text: viewMarkdownText(doc.body).slice(0, 40_000),
      sections: wikiDoc.sections.map((section) => ({
        id: section.id,
        title: section.title,
        text: viewMarkdownText(section.body).slice(0, 4000)
      }))
    });
  }

  // Export Plans & Design HTML prototypes / Open Artifact artboards and validation assets into static site
  const exportedPlans = plans.map((pkg) => {
    const planHash = hash(pkg.id).slice(0, 14);
    const boards = pkg.designBoards.map((board) => {
      if (board.kind === 'html-prototype' && board.filePath) {
        try {
          const abs = readerDocumentPath(root, board.filePath);
          if (existsSync(abs) && statSync(abs).isFile() && statSync(abs).size <= 1_000_000) {
            const rel = `previews/${planHash}/${board.id}.html`;
            saveHtml(rel, wrapHtmlFragment(readFileSync(abs, 'utf8'), board.label, board.id));
            return { ...board, staticUrl: `./${rel}` };
          }
        } catch { /* skip unreadable board */ }
      }
      return board;
    });
    const validationAssets = pkg.validationAssets.map((asset) => {
      try {
        if (isExcluded(asset.path) || !walkFiles(root, asset.path, 1).includes(asset.path)) return asset;
        const abs = resolveProjectPath(root, asset.path, 'plan validation asset');
        const maxBytes = asset.kind === 'image' ? 10_000_000 : 1_000_000;
        if (existsSync(abs) && statSync(abs).isFile() && statSync(abs).size <= maxBytes) {
          const rel = `plan-assets/${planHash}/${asset.name}`;
          if (offline) {
            offline[rel] = asset.kind === 'image'
              ? `data:${asset.mimeType};base64,${readFileSync(abs).toString('base64')}`
              : readFileSync(abs, 'utf8');
          } else {
            const dst = path.join(resolvedOut, rel);
            mkdirSync(path.dirname(dst), { recursive: true });
            copyFileSync(abs, dst);
          }
          return { ...asset, staticUrl: `./${rel}` };
        }
      } catch { /* skip unreadable asset */ }
      return asset;
    });
    return { ...pkg, designBoards: boards, validationAssets };
  });

  saveJson('data/plans.json', { plans: exportedPlans, groups, latestVerify });
  saveJson('data/lens.json', lens);
  saveJson('data/search-index.json', searchIndex);
  saveJson('data/bootstrap.json', {
    mode: 'static',
    exportedAt,
    snapshotId,
    config: {
      locale: config.locale,
      projectId,
      displayName: project.displayName ?? null,
      repositories: config.repositories.map((repo) => ({ id: repo.id })),
      maxCards: config.maxCards,
      staticMode: true,
      exportedAt,
      snapshotId
    },
    catalog: {
      issues: primary.issues,
      documents: allDocs.map(({ markdown: _markdown, body: _body, diagrams, sections, ...document }) => ({
        ...document,
        sections: sections.map(({ body: _sectionBody, ...section }) => section),
        diagrams: diagrams.map(({ code: _code, ...diagram }) => diagram)
      }))
    },
    map,
    blueprint: readerBlueprint(audit.blueprint),
    auditSummary: audit.summary,
    plansCount: exportedPlans.filter((p) => !p.archived).length,
    latestVerify,
    lensSummary: lens.summary,
    documentFiles,
    directSourceFiles,
    aliases,
    explainerFiles
  });
  if (offline) {
    // Parse as JSON, not a JS object literal: even "__proto__" remains ordinary data.
    const encoded = JSON.stringify(JSON.stringify(offline)).replaceAll('<', '\\u003c');
    writeFileSync(path.join(resolvedOut, 'assets/content.js'), `window.__LUMINE_OFFLINE__ = JSON.parse(${encoded});\n`);
  }
  writeFileSync(path.join(resolvedOut, 'index.html'), index, 'utf8');
  writeJsonFile(path.join(resolvedOut, '.lumine-static-export.json'), {
    schemaVersion: 1, exportedAt, snapshotId, documents: allDocs.length, sources: exportedSources, explainers: exportedExplainers, plans: exportedPlans.length
  });

  writeJsonFile(path.join(resolvedOut, 'export-files.json'), {
    schemaVersion: 1, snapshotId, exportedAt,
    documents: allDocs.map(doc => doc.path),
    plans: planDocs.map(doc => doc.path),
    sources: sourceIndex,
    explainers: explainerFiles,
    previews: exportedPlans.flatMap(pkg => pkg.designBoards.filter(board => board.staticUrl).map(board => board.filePath)),
    attachments: exportedPlans.flatMap(pkg => pkg.validationAssets.filter(asset => asset.staticUrl).map(asset => asset.path))
  });

  return {
    outDir: resolvedOut,
    exportedAt,
    snapshotId,
    documents: allDocs.length,
    sources: exportedSources,
    explainers: exportedExplainers,
    plans: exportedPlans.length,
    totalBytes: directoryBytes(resolvedOut)
  };
}
