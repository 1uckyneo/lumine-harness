import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import type { HarnessProduct } from "./contracts.ts";
import { isHarnessProduct } from "./products.ts";

export interface RepositoryConfig { id: string; path: string; }
export interface DesignConfig { openArtifactDir: string; [key: string]: unknown; }
export interface VerifyConfig { commands?: string[]; }
export interface ProjectConfig {
  schemaVersion: 2 | 3 | 4;
  locale: "zh-CN" | "en";
  displayName?: string;
  workflowVersion: 2 | 3;
  design: DesignConfig;
  verify?: VerifyConfig;
  repositories: RepositoryConfig[];
  wiki: { root: string; watchScopes: Array<{ repoId: string; path: string }>; maxCards: number; maxContextChars: number };
  selectedAdapters: HarnessProduct[];
  extensions: Record<string, unknown>;
  autonomy: { maxContinuationChain: number; noProgressThreshold: number };
  [key: string]: unknown;
}

function object(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${name} must be an object`);
  return value as Record<string, unknown>;
}
function positive(value: unknown, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || Number(value) < 1) throw new Error(`${name} must be a positive integer`);
  return Number(value);
}
export function resolveProjectPath(root: string, relative: string, name = "path"): string {
  if (!relative || path.isAbsolute(relative) || relative.includes("\0")) throw new Error(`${name} must be a project-relative path`);
  const base = path.resolve(root);
  const resolved = path.resolve(base, relative);
  if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) throw new Error(`${name} escapes the project root`);
  // Resolve the nearest existing ancestor, including a symlink in a new path.
  let ancestor = resolved;
  while (!existsSync(ancestor) && path.dirname(ancestor) !== ancestor) ancestor = path.dirname(ancestor);
  let baseAncestor = base;
  while (!existsSync(baseAncestor) && path.dirname(baseAncestor) !== baseAncestor) baseAncestor = path.dirname(baseAncestor);
  const canonicalBase = path.resolve(realpathSync(baseAncestor), path.relative(baseAncestor, base));
  const canonicalResolved = path.resolve(realpathSync(ancestor), path.relative(ancestor, resolved));
  if (canonicalResolved !== canonicalBase && !canonicalResolved.startsWith(`${canonicalBase}${path.sep}`)) throw new Error(`${name} escapes the project root through a symlink`);
  return resolved;
}
// The design parent is portable team configuration. Selecting it never creates
// a canvas or changes the editor's settings for other artifact types.
export function resolveDesignConfig(root: string, raw?: unknown, selectedDir?: string): DesignConfig {
  const design = raw === undefined ? {} : object(raw, "design");
  const { openArtifactDir: configuredDir = "docs/plans" } = design;
  const value = selectedDir ?? configuredDir;
  if (typeof value !== "string" || !value.trim() || value !== value.trim() ||
      /[\\:*?"<>|\x00-\x1f\x7f]/.test(value) || path.posix.isAbsolute(value))
    throw new Error("design.openArtifactDir must be a portable project-relative directory");
  const relative = value.replace(/^\.\//, "").replace(/\/$/, "");
  const segments = relative.split("/");
  if (segments.some((part) => !part || part === "." || part === ".." ||
      /^(?:\.git|\.lumine(?:-migrations)?|\.agents|\.codex|\.trae|\.qoder|\.opencode|node_modules)$/i.test(part)))
    throw new Error("design.openArtifactDir must be a project directory outside repository metadata");
  if (segments.some((part) => /[. ]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))
    throw new Error("design.openArtifactDir contains a non-portable directory name");
  let directory = root;
  for (const segment of segments) {
    directory = path.join(directory, segment);
    const entry = lstatSync(directory, { throwIfNoEntry: false });
    if (entry && !entry.isDirectory())
      throw new Error("design.openArtifactDir must use directories, not files or symlinks");
  }
  return { ...design, openArtifactDir: relative };
}

export function loadProjectConfig(root: string): ProjectConfig {
  const file = resolveProjectPath(root, ".lumine/project.json", "project config");
  return parseProjectConfig(root, existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});
}

/** Validate the effective configuration before a migration writes it or the Runtime uses it. */
export function parseProjectConfig(root: string, value: unknown, selectedDir?: string): ProjectConfig {
  const raw = object(value, "project config");
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== 2 && raw.schemaVersion !== 3 && raw.schemaVersion !== 4) throw new Error("Unsupported project schemaVersion; use the upgrade tool.");
  if (raw.workflowVersion !== undefined && raw.workflowVersion !== 2 && raw.workflowVersion !== 3) throw new Error("Unsupported workflowVersion");
  const locale = raw.locale ?? "en";
  if (locale !== "zh-CN" && locale !== "en") throw new Error("locale must be zh-CN or en");
  if (raw.displayName !== undefined && (typeof raw.displayName !== "string" || !raw.displayName.trim() || raw.displayName.length > 120 || /[\x00-\x1f\x7f]/.test(raw.displayName))) throw new Error("displayName must be a non-empty project label of at most 120 characters");
  const entries = raw.repositories ?? [{ id: "root", path: "." }];
  if (!Array.isArray(entries) || entries.length === 0) throw new Error("repositories must be a non-empty array");
  const ids = new Set<string>();
  const repositories = entries.map((entry) => {
    const repo = object(entry, "repository");
    if (typeof repo.id !== "string" || !/^[a-z0-9][a-z0-9_-]*$/i.test(repo.id) || ids.has(repo.id)) throw new Error("repository IDs must be unique stable identifiers");
    if (typeof repo.path !== "string") throw new Error("repository.path is required");
    resolveProjectPath(root, repo.path, "repository.path");
    ids.add(repo.id);
    return { id: repo.id, path: repo.path };
  });
  const wiki = raw.wiki === undefined ? {} : object(raw.wiki, "wiki");
  const wikiRoot = wiki.root ?? "docs/repowiki";
  if (typeof wikiRoot !== "string") throw new Error("wiki.root must be a relative path");
  resolveProjectPath(root, wikiRoot, "wiki.root");
  const scopes = wiki.watchScopes ?? repositories.map((repo) => ({ repoId: repo.id, path: "." }));
  if (!Array.isArray(scopes)) throw new Error("wiki.watchScopes must be an array");
  const watchScopes = scopes.map((entry) => {
    const scope = object(entry, "watch scope");
    const repo = repositories.find((item) => item.id === scope.repoId);
    if (!repo || typeof scope.path !== "string") throw new Error("watch scope requires a registered repoId and relative path");
    resolveProjectPath(resolveProjectPath(root, repo.path), scope.path, "watch scope path");
    return { repoId: repo.id, path: scope.path };
  });
  const adapters = raw.selectedAdapters ?? [];
  if (!Array.isArray(adapters) || adapters.some((item) => !isHarnessProduct(item))) throw new Error("selectedAdapters contains an unsupported product");
  const autonomy = raw.autonomy === undefined ? {} : object(raw.autonomy, "autonomy");
  const verifyRaw = raw.verify === undefined ? undefined : object(raw.verify, "verify");
  const verifyCommands = verifyRaw?.commands === undefined ? undefined : verifyRaw.commands;
  if (verifyCommands !== undefined && (!Array.isArray(verifyCommands) || verifyCommands.some((c) => typeof c !== "string" || !c.trim()))) {
    throw new Error("verify.commands must be an array of non-empty shell commands");
  }
  return {
    ...raw, schemaVersion: raw.schemaVersion === 4 ? 4 : raw.schemaVersion === 3 ? 3 : 2, locale, displayName: typeof raw.displayName === "string" ? raw.displayName.trim() : undefined, workflowVersion: raw.workflowVersion === 3 ? 3 : 2, repositories,
    design: resolveDesignConfig(root, raw.design, selectedDir),
    ...(verifyCommands ? { verify: { commands: verifyCommands as string[] } } : {}),
    wiki: { root: wikiRoot, watchScopes, maxCards: positive(wiki.maxCards, 6, "wiki.maxCards"), maxContextChars: positive(wiki.maxContextChars, 12000, "wiki.maxContextChars") },
    selectedAdapters: [...new Set(adapters)] as HarnessProduct[],
    extensions: raw.extensions === undefined ? {} : object(raw.extensions, "extensions"),
    autonomy: { maxContinuationChain: positive(autonomy.maxContinuationChain, 20, "autonomy.maxContinuationChain"), noProgressThreshold: positive(autonomy.noProgressThreshold, 2, "autonomy.noProgressThreshold") }
  };
}
