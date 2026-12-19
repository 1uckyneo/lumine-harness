import type { SourceRef } from './types.ts';

/** Resolve exact moves first, then a document move while retaining an unmapped fragment.
 * A target fragment explicitly replaces the old fragment. Never manufacture a double #.
 * Shared by reading and prospective write validation so both reject the same cycles.
 */
export function resolveAliasReference(reference: string, aliases: Record<string, string>): string {
  const visited = new Set<string>();
  let next = reference;
  for (;;) {
    if (!next || next.split('#').length > 2 || next.endsWith('#')) throw new Error('REFERENCE_INVALID');
    if (visited.has(next)) throw new Error('REFERENCE_ALIAS_CYCLE');
    visited.add(next);
    const [document, fragment] = next.split('#');
    if (Object.hasOwn(aliases, next)) { next = aliases[next]; continue; }
    if (!Object.hasOwn(aliases, document)) return next;
    const target = aliases[document];
    if (typeof target !== 'string') throw new Error('REFERENCE_INVALID');
    next = target.includes('#') || !fragment ? target : `${target}#${fragment}`;
  }
}

export function documentRepoId(repositories: string[], fallback = 'project'): string {
  return repositories.length === 1 ? repositories[0] : fallback;
}

export interface ParsedSourceSpec {
  repoId: string;
  path: string;
  symbol?: string;
  startLine?: number;
  endLine?: number;
}

/** Parses inline source specifiers such as "source://path/to/file.ts#myFunc", "repo:path/file.go#L10-L40", or "src/app.ts#App". */
export function parseSourceSpecifier(rawSpec: string, fallbackRepoId = 'project', explicitSymbol?: string): ParsedSourceSpec | null {
  let spec = rawSpec.trim();
  if (!spec) return null;
  const explicitPath = spec.startsWith('source://');
  if (explicitPath) spec = spec.slice('source://'.length);
  else if (spec.startsWith('source:')) return null; // Legacy source:<id> points to a named source ID, not a path.
  if (!spec || spec.startsWith('/') || spec.includes('\\') || spec.split('/').includes('..')) return null;

  let fragment = '';
  const hashIndex = spec.indexOf('#');
  if (hashIndex >= 0) {
    fragment = spec.slice(hashIndex + 1).trim();
    spec = spec.slice(0, hashIndex).trim();
  }
  let repoId = fallbackRepoId;
  let filePath = spec;
  const colonIndex = spec.indexOf(':');
  if (colonIndex > 0) {
    const candidateRepo = spec.slice(0, colonIndex);
    if (/^[a-zA-Z0-9._-]+$/.test(candidateRepo)) {
      repoId = candidateRepo;
      filePath = spec.slice(colonIndex + 1);
    }
  }
  if (!filePath || filePath.startsWith('/') || filePath.split('/').includes('..')) return null;
  // An explicit URI can name a root file like LICENSE. Bare names may be legacy source IDs.
  if (!filePath.includes('/') && !filePath.includes('.') && !(explicitPath && /^[\p{L}\p{N}_-]+$/u.test(filePath))) return null;

  let symbol = explicitSymbol?.trim() || undefined;
  let startLine: number | undefined;
  let endLine: number | undefined;
  if (fragment) {
    const range = /^L([1-9]\d*)(?:-L?([1-9]\d*))?$/.exec(fragment);
    if (range) {
      startLine = Number(range[1]);
      endLine = range[2] ? Number(range[2]) : undefined;
    } else if (!symbol) {
      try { symbol = decodeURIComponent(fragment); } catch { return null; }
    }
  }
  return {
    repoId,
    path: filePath,
    ...(symbol ? { symbol } : {}),
    ...(startLine !== undefined ? { startLine } : {}),
    ...(endLine !== undefined ? { endLine } : {})
  };
}

// A file may have multiple independent links. Never resolve a different range by file order.
export function findSourceRef(sources: SourceRef[], spec: ParsedSourceSpec): SourceRef | undefined {
  return sources.find((item) => item.repoId === spec.repoId && item.path === spec.path
    && (item.symbol ?? '') === (spec.symbol ?? '') && item.startLine === spec.startLine && item.endLine === spec.endLine);
}
