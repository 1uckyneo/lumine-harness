import { createServer, type Server, type ServerResponse } from 'node:http';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { loadProjectConfig, resolveProjectPath } from '../core/project-config.ts';
import { findPlanPackage, readPlanView, readLatestVerifySummary } from '../core/plans-manager.ts';
import { containedPath, readerDocumentPath, hash, isExcluded, readSource, resolveWikiReaderDir, slash, sourcePath, walkFiles, wikiConfig } from './files.ts';
import { auditKnowledge, inspectKnowledge, mapKnowledge, navigationKnowledge, queryKnowledge, relatedKnowledge, resolveKnowledgeReference, showKnowledge } from './engine.ts';
import { analyzeChangeLens } from './change-lens.ts';
import { readWikiLock, lockSourceKey } from './lockfile.ts';
import { searchKnowledgePage } from './search.ts';
import { parseDocument, parseSourceSpecifier } from './documents.ts';
import { parseSections } from './sections.ts';
import type { Collection, Freshness, SourceRef } from './types.ts';
import { highlightCode, sourceLanguage } from './highlight.ts';
import { readExplainer, explainerFonts, wrapHtmlFragment } from './explainers.ts';
import { offlineDownload } from './offline-download.ts';
import { contextKnowledge, impactKnowledge } from './context.ts';

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
function json(response: ServerResponse, status: number, body: unknown): void { response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); response.end(JSON.stringify(body)); }

interface SearchCursor { version: 1; fingerprint: string; offset: number }
function decodeSearchCursor(value: string): SearchCursor {
  if (value.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('SEARCH_CURSOR_INVALID');
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')); }
  catch { throw new Error('SEARCH_CURSOR_INVALID'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('SEARCH_CURSOR_INVALID');
  const cursor = parsed as Partial<SearchCursor>;
  if (cursor.version !== 1 || typeof cursor.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(cursor.fingerprint) || !Number.isSafeInteger(cursor.offset) || cursor.offset! < 1) throw new Error('SEARCH_CURSOR_INVALID');
  return cursor as SearchCursor;
}

export async function serveWiki(root: string, options: { port?: number; assetsRoot?: string } = {}): Promise<{ server: Server; url: string; close: () => Promise<void> }> {
  const assets = options.assetsRoot ?? process.env.LUMINE_WIKI_ASSETS_ROOT ?? resolveWikiReaderDir(root, import.meta.url), config = wikiConfig(root), project = loadProjectConfig(root);
  const markerFile = containedPath(root, '.lumine/root.json', false);
  const marker = existsSync(markerFile) ? JSON.parse(readFileSync(markerFile, 'utf8')) as { projectId?: unknown } : {};
  const projectId = typeof marker.projectId === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(marker.projectId) ? marker.projectId : null;
  const canonicalRoot = (() => { try { return realpathSync(path.resolve(root)); } catch { return path.resolve(root); } })();
  const rootHash = hash(canonicalRoot).slice(0, 16);
  const fonts = explainerFonts(assets);
  const offlineExport = () => lstatSync(path.join(assets, 'reader-offline.js'), { throwIfNoEntry: false })?.isFile() ?? false;
  let exporting = false;
  let origin = '';

  const server = createServer(async (request, response) => {
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('referrer-policy', 'no-referrer');
    response.setHeader('cross-origin-resource-policy', 'same-origin');
    response.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (request.headers.host !== origin.replace('http://', '')) { json(response, 403, { code: 'ORIGIN_REJECTED' }); return; }
    if (!['GET', 'HEAD'].includes(request.method ?? '')) { response.setHeader('allow', 'GET, HEAD'); json(response, 405, { code: 'READ_ONLY' }); return; }
    try {
      if ((request.url?.length ?? 0) > 8192) throw new Error('REQUEST_TOO_LONG');
      const url = new URL(request.url ?? '/', origin);
      if (url.origin !== origin || url.username || url.password) { json(response, 403, { code: 'ORIGIN_REJECTED' }); return; }
      if (request.headers.origin && request.headers.origin !== origin) {
        const font = request.headers.origin === 'null' && !url.search ? fonts.read(url.pathname) : null;
        if (!font) { json(response, 403, { code: 'ORIGIN_REJECTED' }); return; }
        response.writeHead(200, { 'content-type': 'font/woff2', 'access-control-allow-origin': 'null', vary: 'Origin', 'cross-origin-resource-policy': 'cross-origin', 'cache-control': 'public, max-age=31536000, immutable', etag: '"' + font.fingerprint + '"' });
        response.end(request.method === 'HEAD' ? undefined : font.bytes); return;
      }
      if (url.pathname === '/api/export/offline') {
        if (request.method !== 'GET') { response.setHeader('allow', 'GET'); json(response, 405, { code: 'READ_ONLY' }); return; }
        if (url.search || url.hash) { json(response, 400, { code: 'OFFLINE_EXPORT_PARAMETERS' }); return; }
        if (request.headers['x-lumine-export'] !== '1' || (request.headers['sec-fetch-site'] && request.headers['sec-fetch-site'] !== 'same-origin')) {
          json(response, 403, { code: 'ORIGIN_REJECTED' }); return;
        }
        if (!offlineExport()) { json(response, 503, { code: 'OFFLINE_EXPORT_UNAVAILABLE' }); return; }
        if (exporting) { json(response, 409, { code: 'OFFLINE_EXPORT_BUSY' }); return; }
        exporting = true;
        try {
          const { filename, bytes } = await offlineDownload(root, assets, project.displayName ?? projectId ?? 'lumine');
          response.writeHead(200, {
            'content-type': 'application/zip',
            'content-disposition': `attachment; filename="lumine-offline.zip"; filename*=UTF-8''${encodeURIComponent(filename)}`,
            'content-length': bytes.length,
            'cache-control': 'no-store'
          });
          response.end(bytes);
        } catch { json(response, 500, { code: 'OFFLINE_EXPORT_FAILED' }); }
        finally { exporting = false; }
        return;
      }
      if (url.pathname === '/api/highlight') {
        json(response, 200, await highlightCode(url.searchParams.get('code') ?? '', url.searchParams.get('language') ?? 'text')); return;
      }
      if (url.pathname === '/api/context') { json(response, 200, contextKnowledge(root, url.searchParams.get('q') ?? '', { reference: url.searchParams.get('id') ?? undefined })); return; }
      if (url.pathname === '/api/impact') {
        const changes = url.searchParams.getAll('path').map((value) => { const index = value.indexOf(':'); if (index < 1) throw new Error('IMPACT_PATH_INVALID'); return { repoId: value.slice(0, index), path: value.slice(index + 1) }; });
        json(response, 200, impactKnowledge(root, changes)); return;
      }
      if (url.pathname === '/api/plans') {
        json(response, 200, {
          ...readPlanView(root),
          latestVerify: readLatestVerifySummary(root)
        });
        return;
      }
      if (url.pathname === '/api/plan-preview') {
        const planId = url.searchParams.get('plan') ?? '';
        const boardId = url.searchParams.get('board') ?? '';
        const pkg = findPlanPackage(root, planId);
        if (!pkg) throw new Error('PLAN_NOT_FOUND');
        const board = pkg.designBoards.find((b) => b.id === boardId);
        if (!board || !board.filePath) throw new Error('BOARD_NOT_FOUND');
        const file = readerDocumentPath(root, board.filePath);
        if (!existsSync(file) || !statSync(file).isFile() || statSync(file).size > 1_000_000) throw new Error('BOARD_NOT_FOUND');
        const rawHtml = readFileSync(file, 'utf8');
        const wrapped = wrapHtmlFragment(rawHtml, board.label, board.id);
        const presentation = fonts.decorate(wrapped, origin);
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': presentation.csp, 'cache-control': 'no-cache' });
        response.end(request.method === 'HEAD' ? undefined : presentation.html); return;
      }
      if (url.pathname === '/api/plan-asset') {
        const planId = url.searchParams.get('plan') ?? '';
        const relPath = (url.searchParams.get('path') ?? '').replace(/^\.\//, '');
        const pkg = findPlanPackage(root, planId);
        if (!pkg) throw new Error('PLAN_NOT_FOUND');
        const pkgRootPrefix = pkg.rootPath;
        if (!relPath || !(relPath === pkgRootPrefix || relPath.startsWith(`${pkgRootPrefix}/`)) || isExcluded(relPath)) {
          throw new Error('ASSET_NOT_ALLOWED');
        }
        const assetMimeMap: Record<string, { mime: string; maxBytes: number; isSvg?: boolean }> = {
          '.png': { mime: 'image/png', maxBytes: 10_000_000 },
          '.jpg': { mime: 'image/jpeg', maxBytes: 10_000_000 },
          '.jpeg': { mime: 'image/jpeg', maxBytes: 10_000_000 },
          '.webp': { mime: 'image/webp', maxBytes: 10_000_000 },
          '.svg': { mime: 'image/svg+xml', maxBytes: 2_000_000, isSvg: true },
          '.json': { mime: 'application/json; charset=utf-8', maxBytes: 1_000_000 },
          '.txt': { mime: 'text/plain; charset=utf-8', maxBytes: 1_000_000 },
          '.log': { mime: 'text/plain; charset=utf-8', maxBytes: 1_000_000 }
        };
        const ext = path.extname(relPath).toLowerCase();
        const spec = assetMimeMap[ext];
        if (!spec) throw new Error('ASSET_NOT_ALLOWED');
        const file = resolveProjectPath(root, relPath, 'plan asset');
        if (!existsSync(file) || !statSync(file).isFile() || statSync(file).size > spec.maxBytes) throw new Error('ASSET_NOT_FOUND');
        const realRel = slash(path.relative(realpathSync(root), realpathSync(file)));
        if (!walkFiles(root, relPath, 1).includes(relPath) || !walkFiles(root, realRel, 1).includes(realRel)) throw new Error('ASSET_EXCLUDED');
        const headers: Record<string, string> = {
          'content-type': spec.mime,
          'cache-control': 'no-cache',
          'x-content-type-options': 'nosniff',
          'content-security-policy': spec.isSvg ? "default-src 'none'; sandbox" : "default-src 'none'; img-src 'self'"
        };
        response.writeHead(200, headers);
        response.end(request.method === 'HEAD' ? undefined : readFileSync(file)); return;
      }
      if (url.pathname === '/api/lens') {
        const range = url.searchParams.get('range') || undefined;
        json(response, 200, analyzeChangeLens(root, { range })); return;
      }
      if (url.pathname === '/api/explainer') {
        const document = showKnowledge(root, url.searchParams.get('document') ?? '');
        const { html } = readExplainer(root, document.id, url.searchParams.get('asset') ?? '', document);
        const presentation = fonts.decorate(html, origin);
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': presentation.csp, 'cache-control': 'no-cache' });
        response.end(request.method === 'HEAD' ? undefined : presentation.html); return;
      }
      if (url.pathname === '/api/config') { json(response, 200, { locale: config.locale, projectId, rootHash, offlineExport: offlineExport(), displayName: project.displayName ?? null, repositories: config.repositories.map((repo) => ({ id: repo.id })), maxCards: config.maxCards }); return; }
      if (url.pathname === '/api/catalog') {
        const primary = inspectKnowledge(root, ['wiki', 'spec', 'plan'], { includeHistoricalWiki: true });
        json(response, 200, { issues: primary.issues, documents: primary.documents.map(({ markdown: _markdown, body: _body, diagrams, sections, ...document }) => ({ ...document, sections: sections.map(({ body: _sectionBody, ...section }) => section), diagrams: diagrams.map(({ code: _code, ...diagram }) => diagram) })) }); return;
      }
      if (url.pathname === '/api/map') { json(response, 200, mapKnowledge(root)); return; }
      if (url.pathname === '/api/blueprint') {
        const audit = auditKnowledge(root);
        json(response, 200, {
          blueprint: {
            topology: audit.blueprint.topology,
            stack: audit.blueprint.stack.slice(0, 24),
            pillars: audit.blueprint.pillars,
            summary: audit.blueprint.summary
          },
          auditSummary: audit.summary
        });
        return;
      }
      if (url.pathname === '/api/navigation') { json(response, 200, navigationKnowledge(root)); return; }
      if (url.pathname === '/api/related') {
        const id = url.searchParams.get('id') ?? '';
        json(response, 200, relatedKnowledge(root, id)); return;
      }
      if (url.pathname === '/api/query') {
        const collection = url.searchParams.get('collection') ?? 'wiki';
        if (!['wiki', 'spec', 'plan'].includes(collection)) throw new Error('COLLECTION_INVALID');
        json(response, 200, queryKnowledge(root, url.searchParams.get('q') ?? '', { limit: Math.min(30, Math.max(1, Number(url.searchParams.get('limit')) || 6)), collection: collection as Collection, repoId: url.searchParams.get('repo') ?? undefined, type: url.searchParams.get('type') ?? undefined, freshness: url.searchParams.get('freshness') as Freshness | null ?? undefined })); return;
      }
      if (url.pathname === '/api/search') {
        const query = url.searchParams.get('q') ?? '', scope = url.searchParams.get('scope') ?? 'wiki';
        if (!['wiki', 'all'].includes(scope)) throw new Error('SEARCH_SCOPE_INVALID');
        const rawLimit = url.searchParams.get('limit');
        const limit = rawLimit === null ? 20 : Number(rawLimit);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 30) throw new Error('SEARCH_PAGE_INVALID');
        const repo = url.searchParams.get('repo') ?? '', type = url.searchParams.get('type') ?? '', freshness = url.searchParams.get('freshness') ?? '';
        if (freshness && !['current', 'stale', 'unverified', 'missing-source', 'conflict'].includes(freshness)) throw new Error('SEARCH_FILTER_INVALID');
        if (repo && !config.repositories.some((item) => item.id === repo)) throw new Error('SEARCH_FILTER_INVALID');
        const primary = inspectKnowledge(root, scope === 'all' ? ['wiki', 'spec', 'plan'] : ['wiki'], { includeHistoricalWiki: scope === 'all' });
        const documents = primary.documents
          .filter((document) => (!repo || document.repositories.includes(repo)) && (!type || document.type === type) && (!freshness || document.freshness === freshness));
        const fingerprint = hash(JSON.stringify({ query, scope, repo, type, freshness, documents: documents.map((document) => [document.id, document.path, document.revision, document.freshness, document.editorialRole, document.normativeScope]) }));
        const rawCursor = url.searchParams.get('cursor');
        const cursor = rawCursor ? decodeSearchCursor(rawCursor) : null;
        if (cursor && cursor.fingerprint !== fingerprint) throw new Error('SEARCH_CURSOR_STALE');
        const offset = cursor?.offset ?? 0;
        const result = searchKnowledgePage(documents, query, limit, offset);
        const nextCursor = result.hasMore ? Buffer.from(JSON.stringify({ version: 1, fingerprint, offset: offset + result.cards.length } satisfies SearchCursor)).toString('base64url') : null;
        json(response, 200, { ...result, nextCursor, issues: primary.issues }); return;
      }
      if (url.pathname === '/api/document') {
        const full = url.searchParams.get('full') === '1';
        const requested = url.searchParams.get('id') ?? '', requestedFragment = full ? url.searchParams.get('fragment') ?? '' : '';
        const reference = `${requested}${requestedFragment ? `#${requestedFragment}` : ''}`;
        const resolved = resolveKnowledgeReference(root, reference), [id, fragment] = resolved.split('#');
        const document = showKnowledge(root, full ? id : reference);
        json(response, 200, { ...document, canonicalReference: `${document.id}${fragment ? `#${fragment}` : ''}` }); return;
      }
      if (url.pathname === '/api/reference') {
        const allowed = [config.root, 'docs/plans', 'docs/specs', 'docs/product-specs', 'docs/exec-plans', 'docs/validation'];
        const permittedFile = (relative: string): string => {
          const directory = allowed.find((base) => relative.startsWith(`${base}/`));
          if (!directory || isExcluded(relative)) throw new Error('REFERENCE_NOT_ALLOWED');
          const base = containedPath(root, directory), file = containedPath(base, relative.slice(directory.length + 1));
          const realRelative = slash(path.relative(realpathSync(root), realpathSync(file)));
          if (!statSync(file).isFile() || !walkFiles(root, relative, 1).includes(relative) || !walkFiles(root, realRelative, 1).includes(realRelative)) throw new Error('REFERENCE_EXCLUDED');
          return file;
        };
        const from = url.searchParams.get('from') ?? '', target = url.searchParams.get('target') ?? '';
        let fromPath: string;
        const sourceOrigin = /^(.*?)#source:(.+)$/.exec(from);
        const owner = sourceOrigin?.[1] ?? from;
        if (sourceOrigin) {
          const document = showKnowledge(root, owner), source = document.sources.find((item) => item.id === sourceOrigin[2]);
          if (!source) throw new Error('SOURCE_NOT_IN_DOCUMENT');
          const excerpt = readSource(root, config, source);
          if (!/\.md$/i.test(source.path) || excerpt.startLine !== 1 || excerpt.endLine !== excerpt.totalLines) throw new Error('SOURCE_RANGE_INVALID');
          const repository = config.repositories.find((item) => item.id === source.repoId)!;
          fromPath = slash(path.join(repository.path, source.path));
        }
        else if ((from.startsWith('docs/plans/') || from.startsWith('docs/validation/')) && from.endsWith('.md')) { permittedFile(from); fromPath = from; }
        else fromPath = showKnowledge(root, from).path;
        if (target.startsWith('source:')) {
          const document = showKnowledge(root, owner);
          const rawId = target.startsWith('source://') ? target : target.slice(7);
          const parsed = target.startsWith('source://') ? parseSourceSpecifier(target, config.repositories[0]?.id ?? 'project') : null;
          const source = document.sources.find((item) => item.id === rawId || (parsed && item.repoId === parsed.repoId && item.path === parsed.path && (!parsed.symbol || item.symbol === parsed.symbol)));
          if (!source) throw new Error('SOURCE_NOT_IN_DOCUMENT');
          sourcePath(root, config, source.repoId, source.path);
          json(response, 200, { kind: 'source', path: source.path, documentId: document.id, sourceId: source.id }); return;
        }
        const address = new URL(target, `https://wiki.invalid/${fromPath}`);
        if (address.origin !== 'https://wiki.invalid' || address.search || !target || target.includes('\\')) throw new Error('REFERENCE_NOT_ALLOWED');
        const relative = decodeURIComponent(address.pathname).slice(1);
        if (!allowed.some((base) => relative.startsWith(`${base}/`)) || /^L\d/.test(decodeURIComponent(address.hash.slice(1)))) {
          const document = showKnowledge(root, owner);
          const requestedFile = path.resolve(root, relative), fragment = decodeURIComponent(address.hash.slice(1));
          const lineRange = fragment ? /^L([1-9]\d*)(?:-L?([1-9]\d*))?$/.exec(fragment) : null;
          const startLine = lineRange ? Number(lineRange[1]) : undefined, endLine = lineRange ? Number(lineRange[2] ?? lineRange[1]) : undefined;
          if (startLine !== undefined && (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) || endLine! < startLine)) throw new Error('SOURCE_RANGE_INVALID');
          const matches = document.sources.filter((source) => {
            const repository = config.repositories.find((item) => item.id === source.repoId);
            return repository && path.resolve(root, repository.path, source.path) === requestedFile;
          });
          if (!matches.length) throw new Error('SOURCE_NOT_IN_DOCUMENT');
          const candidates = matches.map((source) => ({ source, excerpt: readSource(root, config, source) }))
            .filter(({ excerpt }) => startLine === undefined || (startLine >= excerpt.startLine && endLine! <= excerpt.endLine))
            .filter(({ source, excerpt }) => !fragment || lineRange || (/\.md$/i.test(source.path) && excerpt.startLine === 1 && excerpt.endLine === excerpt.totalLines))
            .sort((a, b) => (a.excerpt.endLine - a.excerpt.startLine) - (b.excerpt.endLine - b.excerpt.startLine));
          if (!candidates.length) throw new Error('SOURCE_RANGE_INVALID');
          if (!fragment && candidates.length > 1) throw new Error('SOURCE_REFERENCE_AMBIGUOUS');
          const { source, excerpt } = candidates[0];
          if (fragment && !lineRange) {
            if (!/\.md$/i.test(source.path) || excerpt.startLine !== 1 || excerpt.endLine !== excerpt.totalLines) throw new Error('SOURCE_REFERENCE_FRAGMENT_INVALID');
            const parsed = parseDocument(excerpt.text, relative, 'validation');
            if (!parsed.sections.some((section) => section.id === fragment)) throw new Error('REFERENCE_FRAGMENT_NOT_FOUND');
            json(response, 200, { kind: 'markdown', path: relative, referenceFrom: `${document.id}#source:${source.id}`, markdown: parsed.body, title: source.title ?? parsed.title, revision: hash(excerpt.text), sections: parsed.sections, fragment }); return;
          }
          json(response, 200, { kind: 'source', path: source.path, documentId: document.id, sourceId: source.id, focusStartLine: startLine, focusEndLine: endLine }); return;
        }
        const file = permittedFile(relative);
        if (!relative.endsWith('.md')) { json(response, 200, { kind: 'attachment', path: relative }); return; }
        if (!relative.startsWith('docs/plans/') && !relative.startsWith('docs/validation/') && !relative.startsWith('docs/specs/')) {
          const document = showKnowledge(root, relative);
          json(response, 200, { kind: 'document', id: document.id, path: document.path, status: document.status, fragment: decodeURIComponent(address.hash.slice(1)) }); return;
        }
        if (statSync(file).size > 2_000_000) throw new Error('REFERENCE_TOO_LARGE');
        const markdown = readFileSync(file, 'utf8');
        if (markdown.includes('\0')) throw new Error('REFERENCE_NOT_TEXT');
        json(response, 200, { kind: 'markdown', path: relative, markdown, title: /^#\s+(.+)$/m.exec(markdown)?.[1] ?? path.basename(relative, '.md'), revision: hash(markdown), sections: parseSections(markdown.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')), fragment: decodeURIComponent(address.hash.slice(1)) }); return;
      }
      if (url.pathname === '/api/source') {
        const directRepo = url.searchParams.get('repo')?.trim();
        const directPath = url.searchParams.get('path')?.trim();
        const requestedSymbol = url.searchParams.get('symbol')?.trim();
        let source: SourceRef;
        let baselineFingerprint: string | null = null;
        let observedAt: string | null = null;
        let docIdForRef = '';

        if (directPath) {
          const repoId = directRepo || config.repositories[0]?.id || 'project';
          const range = requestedSymbol?.match(/^L([1-9]\d*)(?:-L([1-9]\d*))?$/);
          source = {
            id: `direct-${hash(`${repoId}:${directPath}`).slice(0, 10)}`,
            repoId,
            path: directPath,
            title: path.posix.basename(directPath),
            ...(range ? { startLine: Number(range[1]), ...(range[2] ? { endLine: Number(range[2]) } : {}) } : requestedSymbol ? { symbol: requestedSymbol } : {})
          };
        } else {
          const document = showKnowledge(root, url.searchParams.get('document') ?? '');
          docIdForRef = document.id;
          const requestedId = url.searchParams.get('id') ?? '';
          const parsedSpec = parseSourceSpecifier(requestedId, config.repositories[0]?.id ?? 'project', requestedSymbol);
          const baseSource = document.sources.find((item) => item.id === requestedId)
            ?? (parsedSpec ? document.sources.find((item) => item.repoId === parsedSpec.repoId && item.path === parsedSpec.path && (!parsedSpec.symbol || item.symbol === parsedSpec.symbol)) : undefined)
            ?? (parsedSpec ? document.sources.find((item) => item.repoId === parsedSpec.repoId && item.path === parsedSpec.path) : undefined);
          if (!baseSource) throw new Error('SOURCE_NOT_IN_DOCUMENT');
          source = requestedSymbol && baseSource.startLine === undefined ? { ...baseSource, symbol: requestedSymbol } : baseSource;
          const lock = readWikiLock(root);
          const lockedDoc = lock.documents[document.id];
          baselineFingerprint = lockedDoc?.sources[lockSourceKey(source)]?.fileHash ?? lockedDoc?.sources[`${source.repoId}:${source.path}`]?.fileHash ?? null;
          observedAt = document.checkedAt;
        }

        const excerpt = readSource(root, config, source);
        const repository = config.repositories.find((item) => item.id === source.repoId)!;
        const sourceRelative = slash(path.join(repository.path, source.path));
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
        json(response, 200, {
          source, ...excerpt, title, highlighted,
          ...(parsed ? { markdown: { body: parsed.body, sections: parsed.sections, title: parsed.title, path: sourceRelative, referenceFrom: docIdForRef ? `${docIdForRef}#source:${source.id}` : undefined } } : {}),
          baselineFingerprint, observedAt, readAt: new Date().toISOString()
        });
        return;
      }
      if (url.pathname.startsWith('/api/')) { json(response, 404, { code: 'ENDPOINT_NOT_FOUND' }); return; }
      const raw = decodeURIComponent(url.pathname), relative = raw === '/' ? 'index.html' : raw.slice(1);
      if (!relative || relative.split('/').some((segment) => segment === '..' || segment.startsWith('.')) || !MIME[path.extname(relative)]) throw new Error('ASSET_NOT_ALLOWED');
      const file = containedPath(assets, relative);
      if (!statSync(file).isFile()) throw new Error('ASSET_NOT_FOUND');
      if (path.extname(file) === '.woff2') response.setHeader('vary', 'Origin');
      response.writeHead(200, { 'content-type': MIME[path.extname(file)], 'cache-control': 'no-cache' });
      if (request.method === 'HEAD') response.end(); else response.end(readFileSync(file));
    } catch (error) {
      const code = error instanceof Error ? error.message : 'REQUEST_FAILED';
      const safe = /^[A-Z0-9_:-]+$/.test(code) ? code : 'REQUEST_FAILED';
      json(response, /NOT_FOUND|NOT_IN_DOCUMENT|NOT_REGISTERED/.test(safe) ? 404 : 400, { code: safe });
    }
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(options.port ?? 4318, '127.0.0.1', () => { const address = server.address(); if (!address || typeof address === 'string') { reject(new Error('SERVER_ADDRESS_INVALID')); return; } origin = `http://127.0.0.1:${address.port}`; resolve(); }); });
  return { server, url: origin, close: () => new Promise<void>((resolve, reject) => { server.close((error) => error ? reject(error) : resolve()); server.closeIdleConnections?.(); }) };
}
