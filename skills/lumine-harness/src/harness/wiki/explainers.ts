import { existsSync, lstatSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { containedPath, readerDocumentPath, hash, wikiConfig } from './files.ts';
import type { KnowledgeDocument } from './types.ts';
import { canvasHeight } from './view-blocks.ts';

export interface ExplainerAsset { id: string; documentId: string; path: string; title: string; text: string }

const LUMINE_CANVAS_UI_CSS = `:root{--bg:#faf7f2;--surface:#ffffff;--surface-muted:#f5f1e8;--border:#e2dcd0;--line:#e2dcd0;--ink:#1e293b;--muted:#64748b;--accent:#9a472f;--accent-soft:#f6ebe4;--success:#15803d;--success-soft:#dcfce7;--warning:#b45309;--warning-soft:#fef3c7;--danger:#b91c1c;--danger-soft:#fee2e2;--radius:10px;--shadow:0 1px 2px rgba(15,23,42,.06)}*{box-sizing:border-box}body{margin:0;padding:18px;background:var(--bg);color:var(--ink);line-height:1.6;font-size:14px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}h1,h2,h3,h4{margin:0 0 10px;line-height:1.35;color:var(--ink)}p{margin:0 0 10px}code{padding:1px 6px;border-radius:4px;background:#f1f5f9;color:#1e293b;font-size:.88em}.card,.lumine-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:16px;box-shadow:var(--shadow)}.grid-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}.grid-3{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}.tabs{display:inline-flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:8px;background:var(--surface-muted);margin-bottom:14px}.tab-btn,.btn{appearance:none;border:1px solid var(--border);border-radius:7px;padding:6px 12px;background:var(--surface);color:var(--ink);font:500 13px/1.4 inherit;cursor:pointer;transition:background .15s,border-color .15s,color .15s}.tab-btn{border-color:transparent;background:transparent;color:var(--muted)}.tab-btn:hover,.btn:hover{border-color:#cbd5e1;color:var(--accent);background:var(--accent-soft)}.tab-btn.is-active,.tab-btn[aria-selected="true"],.btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}.badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:var(--surface-muted);color:var(--muted)}.badge-accent{background:var(--accent-soft);color:var(--accent)}.badge-ok{background:var(--success-soft);color:var(--success)}.badge-warn{background:var(--warning-soft);color:var(--warning)}.badge-danger{background:var(--danger-soft);color:var(--danger)}.callout{border-left:4px solid var(--accent);padding:6px 0 6px 14px;margin:12px 0;color:var(--ink)}.stat{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border:1px solid var(--border);border-radius:8px;background:var(--surface)}.stat small{font-size:12px;color:var(--muted)}.stat strong{font-size:22px;line-height:1.2}table{width:100%;border-collapse:collapse;font-size:13px;background:var(--surface);border:1px solid var(--border);border-radius:8px;overflow:hidden}th,td{padding:9px 12px;border-bottom:1px solid var(--border);text-align:left;vertical-align:top}th{background:var(--surface-muted);font-weight:600}`;

/** Wraps an HTML fragment in a clean self-contained warm-themed document with offline UI tokens and auto-resize messaging. */
export function wrapHtmlFragment(html: string, title: string, assetId: string): string {
  const trimmed = html.trim();
  // The root scrollHeight bottoms out at the previous viewport height. Measure the body to allow shrinkage.
  const resizeScript = `<script>(function(){
    var asset=${JSON.stringify(assetId).replaceAll('<', '\\u003c')}, previous;
    function send(){
      var body=document.body, box=body.getBoundingClientRect();
      var bottom=box.top+window.scrollY+Math.max(body.scrollHeight,box.height)+(parseFloat(getComputedStyle(body).marginBottom)||0);
      var height=Math.max(${canvasHeight.min},Math.min(${canvasHeight.max},Math.ceil(bottom)));
      if(height===previous)return;
      previous=height;
      parent.postMessage({type:'lumine:resize',asset:asset,height:height},'*');
    }
    parent.postMessage({type:'lumine:ready',asset:asset},'*');
    window.addEventListener('load',send);
    if(window.ResizeObserver)new ResizeObserver(send).observe(document.body);
    send();
  })();</script>`;
  if (/<!doctype|<html\b/i.test(trimmed)) {
    if (trimmed.includes('lumine:resize')) return trimmed;
    return /<\/body>/i.test(trimmed) ? trimmed.replace(/<\/body>/i, `${resizeScript}</body>`) : `${trimmed}\n${resizeScript}`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/</g, '&lt;')}</title><style data-lumine-canvas-ui>${LUMINE_CANVAS_UI_CSS}</style></head><body>${trimmed}${resizeScript}</body></html>`;
}

/** Reads an interactive HTML explainer from inline ```html lumine blocks, direct relative .html files under wiki root, or legacy assets/registry.json. */
export function readExplainer(root: string, documentId: string, id: string, doc?: KnowledgeDocument): { asset: ExplainerAsset; html: string } {
  const wikiRoot = wikiConfig(root).root;
  // 1. Check inline ```html lumine blocks on the document
  if (doc?.inlineHtmlBlocks?.length) {
    const cleanId = id.startsWith('inline:') ? id.slice(7) : id;
    const inline = doc.inlineHtmlBlocks.find((item) => item.id === cleanId);
    if (inline) {
      let rawHtml = inline.html;
      if (inline.src) {
        const docDir = path.posix.dirname(doc.path);
        const rel = path.posix.normalize(path.posix.join(docDir, inline.src));
        const base = containedPath(root, wikiRoot, false);
        const target = readerDocumentPath(base, rel.startsWith(`${wikiRoot}/`) ? rel.slice(wikiRoot.length + 1) : inline.src);
        if (!statSync(target).isFile() || statSync(target).size > 512_000) throw new Error('EXPLAINER_TOO_LARGE');
        rawHtml = readFileSync(target, 'utf8');
      }
      return {
        asset: { id: inline.id, documentId, path: inline.src ?? `inline:${inline.id}`, title: inline.title, text: inline.text },
        html: wrapHtmlFragment(rawHtml, inline.title, id)
      };
    }
  }
  // 2. Direct relative .html file under wiki root (zero registry.json ceremony!)
  if (/\.html$/i.test(id) && !path.isAbsolute(id) && !id.includes('\\') && !id.split('/').includes('..')) {
    const base = containedPath(root, wikiRoot);
    const target = readerDocumentPath(base, id.replace(/^\.\//, ''));
    if (!statSync(target).isFile() || statSync(target).size > 512_000) throw new Error('EXPLAINER_TOO_LARGE');
    const html = readFileSync(target, 'utf8');
    if (html.includes('\0')) throw new Error('EXPLAINER_NOT_TEXT');
    return {
      asset: { id, documentId, path: id, title: path.posix.basename(id, '.html'), text: path.posix.basename(id, '.html') },
      html: wrapHtmlFragment(html, path.posix.basename(id, '.html'), id)
    };
  }
  // 3. Legacy assets/registry.json fallback
  const base = containedPath(root, `${wikiRoot}/assets`);
  const file = containedPath(base, 'registry.json');
  if (statSync(file).size > 256_000) throw new Error('EXPLAINER_REGISTRY_TOO_LARGE');
  const registry = JSON.parse(readFileSync(file, 'utf8')) as { schemaVersion?: unknown; entries?: ExplainerAsset[] };
  if (registry.schemaVersion !== 1 || !Array.isArray(registry.entries)) throw new Error('EXPLAINER_REGISTRY_INVALID');
  const seen = new Set<string>();
  for (const item of registry.entries) {
    if (!item || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(item.id) || seen.has(item.id) || !item.documentId || !item.title?.trim() || !item.text?.trim() || !/\.html$/i.test(item.path) || path.isAbsolute(item.path) || item.path.includes('\\')) throw new Error('EXPLAINER_REGISTRY_INVALID');
    seen.add(item.id);
  }
  const asset = registry.entries.find((item) => item.id === id && item.documentId === documentId);
  if (!asset) throw new Error('EXPLAINER_NOT_REGISTERED');
  const target = readerDocumentPath(base, asset.path);
  if (!statSync(target).isFile() || statSync(target).size > 512_000) throw new Error('EXPLAINER_TOO_LARGE');
  const html = readFileSync(target, 'utf8');
  if (html.includes('\0')) throw new Error('EXPLAINER_NOT_TEXT');
  return { asset, html };
}

// Opaque sandbox origin: inline presentation scripts may run, but cannot reach
// the host DOM, storage, network, forms, popups, or business endpoints.
export const EXPLAINER_CSP = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

interface ReaderFontBundle { css: string; files: Map<string, string> }
const FONT_PATH = /^fonts\/(?:noto-(?:serif|sans)-sc|ibm-plex-mono)-[A-Za-z0-9_.-]+\.woff2$/;
const FONT_FAMILY = /font-family\s*:\s*["']?(Noto Serif SC Variable|Noto Sans SC Variable|IBM Plex Mono)["']?\s*(?:;|$)/;
const FONT_THEME = ':root{--lumine-font-sans:"Noto Sans SC Variable",sans-serif;--lumine-font-serif:"Noto Serif SC Variable",serif;--lumine-font-mono:"IBM Plex Mono","Noto Sans SC Variable",monospace}body{font-family:var(--lumine-font-sans)}h1,h2,h3,h4{font-family:var(--lumine-font-serif)}code,pre{font-family:var(--lumine-font-mono)}button,input,select,textarea{font-family:inherit}';

/** Only shipped, hash-verified WOFF2 declarations become available to opaque frames. */
export function explainerFonts(assets: string, readAsset?: (name: string) => Buffer): {
  decorate: (html: string, origin: string) => { html: string; csp: string };
  read: (pathname: string) => { bytes: Buffer; fingerprint: string } | null;
} {
  let saved: { key: string; bundle: ReaderFontBundle } | null = null;
  const bundle = (): ReaderFontBundle => {
    // Minimal custom reader fixtures do not promise the bundled typography.
    if (!existsSync(path.join(assets, 'manifest.json'))) return { css: '', files: new Map() };
    const manifestFile = containedPath(assets, 'manifest.json');
    const info = statSync(manifestFile);
    if (!info.isFile() || info.size > 2_000_000) throw new Error('READER_FONT_MANIFEST_INVALID');
    const stylesheet = containedPath(assets, 'reader.css'), cssInfo = statSync(stylesheet);
    if (!cssInfo.isFile() || cssInfo.size > 2_000_000) throw new Error('READER_FONT_STYLES_INVALID');
    const key = `${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}/${cssInfo.ino}:${cssInfo.size}:${cssInfo.mtimeMs}:${cssInfo.ctimeMs}`;
    if (saved?.key === key) return saved.bundle;
    const manifest = JSON.parse((readAsset?.('manifest.json') ?? readFileSync(manifestFile)).toString('utf8')) as { schemaVersion?: unknown; files?: Record<string, unknown> };
    if (manifest.schemaVersion !== 1 || !manifest.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files)) throw new Error('READER_FONT_MANIFEST_INVALID');
    const expected = manifest.files['reader.css'];
    if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) throw new Error('READER_FONT_STYLES_INVALID');
    const css = (readAsset?.('reader.css') ?? readFileSync(stylesheet)).toString('utf8');
    if (hash(css) !== expected) throw new Error('READER_FONT_STYLES_CHANGED');
    const files = new Map<string, string>(), rules: string[] = [];
    for (const match of css.matchAll(/@font-face\s*\{([^{}]*)\}/g)) {
      const body = match[1], family = FONT_FAMILY.exec(body)?.[1];
      if (!family) continue;
      const resource = /url\(\s*["']?\.\/(fonts\/[A-Za-z0-9_.-]+\.woff2)["']?\s*\)/.exec(body)?.[1];
      const weight = /font-weight\s*:\s*(\d{1,3}(?:\s+\d{1,3})?)\s*(?:;|$)/.exec(body)?.[1];
      const range = /unicode-range\s*:\s*([^;]+)(?:;|$)/.exec(body)?.[1];
      const fingerprint = resource && manifest.files[resource];
      if (!resource || !FONT_PATH.test(resource) || typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint) || !weight
        || range && !/^U\+[A-Fa-f0-9?]+(?:-[A-Fa-f0-9]+)?(?:\s*,\s*U\+[A-Fa-f0-9?]+(?:-[A-Fa-f0-9]+)?)*$/.test(range)) throw new Error('READER_FONT_RULE_INVALID');
      files.set(resource, fingerprint);
      // Reconstruct the allow-listed declarations; no unrelated CSS or URL is injected.
      rules.push(`@font-face{font-family:"${family}";font-style:normal;font-display:swap;font-weight:${weight};src:url("/${resource}") format("woff2");${range ? `unicode-range:${range}` : ''}}`);
    }
    const next = { css: rules.length ? rules.join('') + FONT_THEME : '', files };
    saved = { key, bundle: next };
    return next;
  };
  return {
    decorate(html, origin) {
      const current = bundle();
      if (!current.css) return { html, csp: EXPLAINER_CSP };
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('READER_FONT_ORIGIN_INVALID');
      const style = `<style data-lumine-fonts>${current.css}</style>`;
      // Ignore closing-head strings within comments, scripts and style blocks.
      const closing = [...html.matchAll(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<\/head\s*>/gi)].find((match) => /^<\/head/i.test(match[0]));
      const result = closing ? html.slice(0, closing.index) + style + html.slice(closing.index)
        : /^\s*<!doctype[^>]*>/i.test(html) ? html.replace(/^(\s*<!doctype[^>]*>)/i, `$1${style}`) : style + html;
      return { html: result, csp: EXPLAINER_CSP.replace("font-src 'none'", `font-src ${origin}/fonts/`) };
    },
    read(pathname) {
      const relative = pathname.slice(1);
      if (!pathname.startsWith('/') || !FONT_PATH.test(relative)) return null;
      const expected = bundle().files.get(relative);
      if (!expected) return null;
      const file = containedPath(assets, relative);
      const info = lstatSync(file);
      if (!info.isFile() || info.size > 2_000_000) throw new Error('READER_FONT_ASSET_INVALID');
      const bytes = readAsset?.(relative) ?? readFileSync(file);
      if (bytes.length < 48 || bytes.subarray(0, 4).toString('ascii') !== 'wOF2' || hash(bytes) !== expected) throw new Error('READER_FONT_ASSET_CHANGED');
      return { bytes, fingerprint: expected };
    },
  };
}
