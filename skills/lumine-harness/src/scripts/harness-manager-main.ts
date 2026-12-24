#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  renameSync,
  statSync,
  chmodSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import ignoreRules from "ignore";
import { parse as parseYaml } from "yaml";
import { fileURLToPath } from "node:url";
import {
  inspectLegacy,
  legacyRetirements,
  pruneRetiredSkillDirectories,
  legacyRetirementConflicts,
  convertLegacyProject,
  convertLegacySessions,
  legacyTransition,
  backupLegacy,
  finishLegacy,
  restoreLegacy,
} from "../migration/legacy.ts";
import { planKnowledgeMigration } from "../migration/knowledge.ts";
import { completeEntry } from "../harness/core/adapter-files.ts";
import { parseProjectConfig } from "../harness/core/project-config.ts";
import { AI_WORKFLOW_SURFACES, isHarnessProduct, ROOT_ADAPTER_ENTRIES } from "../harness/core/products.ts";
import { observationFilePath, verifyRuntimeEvidence } from "../harness/core/verification.ts";
import { readerBundle, READER_ROOT } from "../harness/wiki/reader-assets.ts";
import { inside, isExcluded, matchesGitRoot, withWikiLock } from "../harness/wiki/files.ts";
import { NAVIGATION_PATH, validateNavigation } from "../harness/wiki/navigation-contract.ts";
const here = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT =
  path.basename(path.dirname(here)) === "src"
    ? path.resolve(here, "../..")
    : path.resolve(here, "..");
export type Locale = "zh-CN" | "en";
type Config = Record<string, any>;
export interface Operation {
  path: string;
  action: "write" | "delete" | "preserve" | "conflict";
  before: string | null;
  after: string | null;
  content?: string;
  mode?: number;
  source?: string;
  sourceHash?: string;
}
export interface Proposal {
  schemaVersion: 2;
  proposalId: string;
  targetRoot: string;
  mode: string;
  locale: Locale;
  createdAt: string;
  project: Config;
  inspect: ReturnType<typeof inspectTarget>;
  operations: Operation[];
  integrity: string;
  warnings: string[];
  retainedReaderAssets?: Record<string, string>;
  reader?: { directory: string; files: number; bytes: number; manifestHash: string };
  /** Absent on older proposals. Never infer a new evidence policy for a saved proposal. */
  requiresHostVerification?: boolean;
  /** Fixed in the signed proposal. Omitted in historic proposals means legacy conversion. */
  knowledgeMode?: "preserve" | "convert";
  legacy?: {
    before: Record<string, string>;
    bridges: Record<string, string>;
    protectedPaths?: string[];
  };
}
export interface ProposalOptions {
  adapters?: string;
  openArtifactDir?: string;
  modules?: string;
  locale?: Locale;
  mode?: string;
  overrides?: Record<string, string>;
  sourceSelfUse?: boolean;
  bundleReader?: boolean;
  reviewedRetirements?: string[];
  reviewedLegacyFiles?: string[];
}
const hash = (v: string | Uint8Array) =>
  createHash("sha256").update(v).digest("hex");
const READER_SOURCE = ".lumine/local/reader-source.json";
const RETAINED_READER_ASSET = /^\.lumine\/wiki-reader\/chunks\/[^/]+\.js(?:\.LEGAL\.txt)?$/;
const RETIRED_DOCUMENT_SEEDS = ["docs/index.md", "docs/workflow-artifacts.md", "docs/FRONTEND.md"];
const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";
const readJson = (f: string): Config => JSON.parse(readFileSync(f, "utf8"));
const slash = (s: string) => s.split(path.sep).join("/");
function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isSymbolicLink()
        ? []
        : e.isDirectory()
          ? [".git", "node_modules"].includes(e.name)
            ? []
            : files(path.join(dir, e.name))
          : e.isFile()
            ? [path.join(dir, e.name)]
            : [],
    )
    .sort();
}
function fingerprint(f: string): string | null {
  if (!existsSync(f)) return null;
  if (!lstatSync(f).isFile() || lstatSync(f).isSymbolicLink())
    throw new Error("Unsupported file type: " + f);
  return hash(readFileSync(f));
}
function target(root: string, rel: string): string {
  if (
    path.isAbsolute(rel) ||
    rel.includes("\\") ||
    rel.split("/").includes("..")
  )
    throw new Error("Unsafe target path: " + rel);
  const f = path.resolve(root, rel);
  if (!f.startsWith(root + path.sep)) throw new Error("Target outside project");
  let p = f;
  while (p !== root) {
    if (lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
      throw new Error("Symlink target rejected: " + rel);
    p = path.dirname(p);
  }
  return f;
}
function atomic(f: string, content: Uint8Array, mode = 0o644) {
  mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + ".lumine-" + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, content, { mode });
    renameSync(tmp, f);
    chmodSync(f, mode);
  } catch (error) {
    rmSync(tmp, { force: true });
    throw error;
  }
}
function ignoredDeliveryFiles(root: string, operations: Operation[]): string[] {
  const paths = operations.filter(op => op.action === "write" && !op.path.startsWith(".lumine/local/") &&
    (op.source || op.path === ".gitattributes" || op.path === ".lumine/project.json" ||
    op.path === ".lumine/root.json" || op.path === ".lumine/managed.json" || isAdapterEntry(op.path))).map(op => op.path);
  try {
    return execFileSync("git", ["check-ignore", "-z", "--stdin"], { cwd: root, input: paths.join("\0") + "\0",
      encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).split("\0").filter(Boolean);
  } catch (error) {
    if ((error as {status?: number}).status === 1) return [];
    throw error;
  }
}
function isAdapterEntry(rel: string) {
  return Object.values(ROOT_ADAPTER_ENTRIES).some(entry => entry?.target === rel) ||
    rel === ".lumine/adapters/deepseek-harness/hooks.json";
}
// A reviewed merge may retain unrelated settings, but must keep each selected handler.
function includesConfiguration(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) return Array.isArray(actual) &&
    expected.every(item => actual.some(candidate => includesConfiguration(candidate, item)));
  if (!expected || typeof expected !== "object") return actual === expected;
  return !!actual && typeof actual === "object" && Object.entries(expected).every(([key, value]) =>
    key === "args" ? JSON.stringify((actual as Config)[key]) === JSON.stringify(value) :
      includesConfiguration((actual as Config)[key], value));
}
// Validate the packaged inputs before planning retirements, then recheck the installed layout.
function checkAdapterFiles(root: string, adapters: string[], packaged = false) {
  if (!adapters.length) return;
  const runtime = path.join(root, packaged ? "assets/harness" : ".lumine");
  const capabilities = readJson(path.join(runtime, "adapter-capabilities.json")).products;
  for (const product of adapters) {
    if (!isHarnessProduct(product)) throw new Error("Unknown adapter");
    const entry = ROOT_ADAPTER_ENTRIES[product];
    const file = entry ? path.join(root, packaged ? "assets/" + entry.asset : entry.target)
      : path.join(runtime, "adapters", product, "bundle/package.json");
    if (!capabilities?.[product] || !completeEntry(root, runtime, product, file, capabilities[product], packaged))
      throw new Error("Incomplete selected adapter entry: " + product);
  }
}
const QODER_LOCAL = ".qoder/settings.local.json";
function checkDelivery(p: Proposal) {
  if (!p.reader) return;
  const bundle = readerBundle(p.targetRoot, READER_ROOT, p.reader.manifestHash);
  for (const op of p.operations) {
    if (op.source || op.action !== "write" || !isAdapterEntry(op.path)) continue;
    const selected = p.project.selectedAdapters.find((name: string) =>
      isHarnessProduct(name) && ROOT_ADAPTER_ENTRIES[name]?.target === op.path);
    if (!isHarnessProduct(selected)) continue;
    const entry = ROOT_ADAPTER_ENTRIES[selected]!;
    const asset = path.join(SKILL_ROOT, "assets", entry.asset);
    if (!entry.target.endsWith(".json") || !includesConfiguration(readJson(target(p.targetRoot, op.path)), readJson(asset)))
      throw new Error("Incomplete selected adapter entry: " + op.path);
  }
  checkAdapterFiles(p.targetRoot, p.project.selectedAdapters);
  if (!p.inspect.hasGit) return;
  if (p.project.selectedAdapters.includes("qoder") &&
      !git(p.targetRoot, ["check-ignore", "--no-index", "--", QODER_LOCAL]))
    throw new Error("Restore .gitignore protection before finalization: " + QODER_LOCAL);
  const ignored = ignoredDeliveryFiles(p.targetRoot, p.operations);
  if (ignored.length) throw new Error("Git ignores required project files: " + ignored.join(", "));
  const paths = [...bundle.files.keys()].map(name => READER_ROOT + "/" + name);
  const attrs = execFileSync("git", ["check-attr", "-z", "--stdin", "text", "eol", "filter", "ident", "working-tree-encoding"],
    { cwd: p.targetRoot, input: paths.concat(".lumine/cli").join("\0") + "\0", encoding: "utf8" }).split("\0");
  for (let i = 0; i + 2 < attrs.length; i += 3) {
    const [rel, attr, value] = attrs.slice(i, i + 3);
    if (rel === ".lumine/cli" ? attr === "eol" && value !== "lf" :
        attr !== "eol" && value !== "unset" && !(attr !== "text" && value === "unspecified"))
      throw new Error("Unsafe Git attribute for " + rel + ": " + attr + "=" + value);
  }
}
function git(root: string, args: string[]): string {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).replace(/\r?\n$/, "");
  } catch {
    return "";
  }
}
const MANIFESTS = new Set([
  "package.json", "go.mod", "pyproject.toml", "requirements.txt", "Cargo.toml", "pom.xml",
  "build.gradle", "build.gradle.kts", "Makefile", "turbo.json", "pnpm-workspace.yaml",
  "pnpm-lock.yaml", "yarn.lock", "package-lock.json", "bun.lock", "bun.lockb",
]);
const COMPOSE = /^(?:docker-)?compose(?:\.[^.]+)*\.ya?ml$/i;

function packageManager(pkg: Config, names: Set<string>) {
  if (typeof pkg.packageManager === "string") return /^(npm|pnpm|yarn|bun)(?:@|$)/.exec(pkg.packageManager)?.[1];
  const managers = [
    names.has("pnpm-lock.yaml") || names.has("pnpm-workspace.yaml") ? "pnpm" : "",
    names.has("yarn.lock") ? "yarn" : "",
    names.has("package-lock.json") ? "npm" : "",
    names.has("bun.lock") || names.has("bun.lockb") ? "bun" : "",
  ].filter(Boolean);
  return managers.length === 1 ? managers[0] : undefined;
}

function workspacePatterns(root: string, names: Set<string>, workspaces?: unknown): string[] {
  let packages: unknown = Array.isArray(workspaces) ? workspaces : (workspaces as Config)?.packages;
  if (names.has("pnpm-workspace.yaml")) {
    try {
      packages = parseYaml(readFileSync(path.join(root, "pnpm-workspace.yaml"), "utf8"), { maxAliasCount: 0 })?.packages;
    } catch { return []; }
  }
  return Array.isArray(packages) ? packages.filter((item) => typeof item === "string" && item.trim()) : [];
}

export function inspectTarget(input: string) {
  const root = realpathSync(path.resolve(input));
  const gitRoot = git(root, ["rev-parse", "--show-toplevel"]);
  const childRepositories: string[] = [];
  const workspacePackages: string[] = [];
  const manifests: { path: string; scriptKeys?: string[] }[] = [];
  const infrastructure: string[] = [];
  const candidateDevServices: { name: string; path: string; kind: "script"; commandHint: string }[] = [];
  const candidateVerifyCommands: string[] = [];
  const skippedDirectories: string[] = [];
  const dirs = ["."];
  let workspaceManager: string | undefined;
  let patterns: string[] = [];
  let isMonorepo = false;
  // Inspect immediate directories and standard package containers without following symlinks.
  // A script key is evidence of a declaration, not a service role or permission to run it.
  for (const rel of dirs) {
    let entries;
    try {
      entries = readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch (error) {
      if (rel === "." || !["EACCES", "EPERM", "ENOENT"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
      skippedDirectories.push(rel);
      continue;
    }
    const names = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
    const child = rel !== "." && entries.some((e) => e.name === ".git" && (e.isFile() || e.isDirectory()));
    if (child) childRepositories.push(rel);
    if (rel === "." || ["apps", "packages", "services"].includes(rel)) {
      for (const entry of entries) {
        const dir = slash(path.join(rel, entry.name));
        if (entry.isDirectory() && !entry.name.startsWith(".") && !isExcluded(dir)) dirs.push(dir);
      }
    }
    if (rel === "." && !names.has("package.json")) {
      patterns = workspacePatterns(root, names);
      workspaceManager = packageManager({}, names);
    }
    const found = [...names].filter((name) => MANIFESTS.has(name)).sort();
    if (rel !== "." && found.length) workspacePackages.push(rel);
    for (const name of names) {
      if (COMPOSE.test(name) || name === "Dockerfile") infrastructure.push(slash(path.join(rel, name)));
    }
    for (const name of found) {
      const file = slash(path.join(rel, name));
      if (name !== "package.json") {
        manifests.push({ path: file });
        continue;
      }
      let pkg: Config;
      try { pkg = readJson(path.join(root, file)); }
      catch { manifests.push({ path: file }); continue; }
      const scripts = pkg?.scripts && typeof pkg.scripts === "object" && !Array.isArray(pkg.scripts) ? pkg.scripts : {};
      const scriptKeys = Object.keys(scripts).filter((key) => typeof scripts[key] === "string" && scripts[key].trim()).sort();
      manifests.push({ path: file, scriptKeys });
      const localManager = packageManager(pkg ?? {}, names);
      if (rel === ".") {
        patterns = workspacePatterns(root, names, pkg?.workspaces);
        workspaceManager = localManager;
      }
      const member = rel !== "." && !child &&
        patterns.some((pattern) => !pattern.startsWith("!") && path.matchesGlob(rel, pattern)) &&
        !patterns.some((pattern) => pattern.startsWith("!") && path.matchesGlob(rel, pattern.slice(1)));
      if (member) isMonorepo = true;
      const manager = localManager ?? (member && !pkg?.packageManager ? workspaceManager : undefined);
      if (!manager) continue;
      const dev = scriptKeys.find((key) => key === "dev" || key === "start:dev");
      if (dev) candidateDevServices.push({
        name: path.basename(path.join(root, rel)), path: rel, kind: "script", commandHint: manager + " run " + dev,
      });
      if (rel === ".") {
        for (const key of ["typecheck", "lint", "test"]) {
          if (scriptKeys.includes(key) && !/no test specified/i.test(scripts[key]))
            candidateVerifyCommands.push((manager === "npm" ? "npm run" : manager) + " " + key);
        }
      }
    }
  }
  const ignorePath = target(root, ".gitignore");
  const ignore = existsSync(ignorePath) ? readFileSync(ignorePath, "utf8") : "";
  const missingGitignorePatterns = [
    ...missingProtections(ignore),
    ...["**/.artifact.json", "**/_agent/"].filter((p) => !ignore.split(/\r?\n/).includes(p)),
  ];

  const nodeProject = manifests.some((entry) => entry.path === "package.json");
  return {
    schemaVersion: 2,
    targetRoot: root,
    childRepositories: childRepositories.sort(),
    workspacePackages: workspacePackages.sort(),
    skippedDirectories: skippedDirectories.sort(),
    manifests,
    infrastructure: infrastructure.sort(),
    hasGit: matchesGitRoot(root, gitRoot),
    gitStatus: git(root, ["status", "--porcelain=v1", "-uall"]),
    topology: childRepositories.length ? "workspace-with-child-repos" : isMonorepo ? "monorepo" : "unknown-traditional",
    signals: {
      // Keep the v3 JSON/env keys. A manifest alone establishes none of these application roles.
      backend: false,
      frontend: false,
      monorepo: isMonorepo,
      dockerCompose: infrastructure.some((file) => COMPOSE.test(path.basename(file))),
      nodeProject,
      database: false,
      libraryOrCli: false,
    },
    candidateVerifyCommands,
    candidateDevServices,
    missingGitignorePatterns,
    aiWorkflowSurfaces: AI_WORKFLOW_SURFACES.filter((f) => existsSync(path.join(root, f))),
  };
}
function missingProtections(body: string, requireExplicit = true): string[] {
  const lines = body.split(/\r?\n/);
  const rules = ignoreRules().add(body);
  return [".lumine/local/", ".lumine-migrations/"].filter((p) => (requireExplicit && !lines.includes(p)) || !rules.ignores(p));
}
function localized(relative: string, locale: Locale): string {
  const local = path.join(SKILL_ROOT, "assets/locales", locale, relative);
  if (locale === "en" && existsSync(local)) return local;
  return path.join(SKILL_ROOT, "assets", relative);
}
function sourceMap(locale: Locale, adapters: string[], reader: ReturnType<typeof readerBundle> | undefined): Map<string, string> {
  const map = new Map<string, string>();
  const add = (
    dir: string,
    prefix: string,
    filter: (f: string) => boolean = () => true,
  ) => {
    for (const f of files(dir)) {
      if (filter(f))
        map.set(
          slash(path.join(prefix, path.relative(dir, f))).replace(
            /\.template$/,
            "",
          ),
          f,
        );
    }
  };
  add(path.join(SKILL_ROOT, "assets/harness"), ".lumine", (f) => {
    const rel = slash(
      path.relative(path.join(SKILL_ROOT, "assets/harness"), f),
    );
    return (
      !rel.startsWith("tests/") &&
      !rel.startsWith("writing-guides/") &&
      !["project.json", "root.json", "managed.json"].includes(rel) &&
      !rel.startsWith("generated") &&
      (!rel.startsWith("adapters/") || rel === "adapters/hook-bootstrap.mjs" || adapters.includes(rel.split("/")[1]))
    );
  });
  if (reader) for (const rel of reader.files.keys()) map.set(READER_ROOT + "/" + rel, path.join(reader.dir, rel));
  // Require both files in the selected language. A missing translation must fail the proposal.
  const assets = path.join(SKILL_ROOT, locale === "en" ? "assets/locales/en" : "assets");
  for (const file of ["writing.md", "ui-copy.md"]) {
    map.set(`.lumine/writing-guides/${file}`, path.join(assets, "harness/writing-guides", file));
  }
  add(localized("skills", locale), ".agents/skills");
  // Upstream method modules have one canonical copy shared by both locales.
  add(path.join(SKILL_ROOT, "assets/skills/lumine-plan/vendor"), ".agents/skills/lumine-plan/vendor");
  add(localized("docs-seed", locale), "docs");
  for (const name of ["AGENTS.md"])
    map.set(name, localized("root/" + name, locale));
  for (const a of adapters) {
    const entry = isHarnessProduct(a) ? ROOT_ADAPTER_ENTRIES[a] : undefined;
    if (entry)
      map.set(entry.target, path.join(SKILL_ROOT, "assets", entry.asset));
  }
  return map;
}
function standardsEntry(root: string, wikiRoot: string, locale: Locale, warnings: string[]) {
  const zh = locale === "zh-CN";
  const nav = target(root, NAVIGATION_PATH);
  if (existsSync(nav)) {
    try {
      const navigation = validateNavigation(readJson(nav));
      if (navigation.norms.length) {
        // Keep a single index, with its per-task scopes. A guides directory grants no authority.
        return zh
          ? "[按任务必读的规范](<" + NAVIGATION_PATH + ">)。按 `norms` 中的适用范围核对对应文档。"
          : "[Required reading by task](<" + NAVIGATION_PATH + ">). Check each document against its scope in `norms`.";
      }
    } catch {
      warnings.push(zh ? "无法解析 .lumine/wiki-navigation.json，请核对规范声明。" : "Check the norms in .lumine/wiki-navigation.json. The navigation contract is invalid.");
    }
  }
  const entry = slash(path.join(wikiRoot, "engineering/README.md"));
  const file = target(root, entry);
  if (existsSync(file) && lstatSync(file).isFile() && readFileSync(file, "utf8").trim())
    return `[${zh ? "工程规范与按任务必读" : "Engineering standards and required reading"}](<${entry}>)`;
  return zh ? "本项目尚未声明规范附件。已有仓库和子仓规则按其适用范围执行。"
    : "No standards attachment is declared here yet. Existing repository and child-repository rules retain their scope.";
}
function renderRootTemplate(
  content: string,
  root: string,
  project: Config,
  locale: Locale,
  warnings: string[],
): string {
  const zh = locale === "zh-CN",
    map = project.repositories
      .map((r: any) => "- " + r.id + ": `" + r.path + "`")
      .join("\n");
  const wikiIndex = slash(path.join(project.wiki.root, "README.md"));
  // If the Wiki already owns one of these entry points, link to it only as the Wiki.
  if (wikiIndex === "docs/README.md" || wikiIndex === "docs/plans/README.md") {
    content = content.split("\n").filter(line => !line.includes("plans/README.md)")).join("\n");
  }
  const wikiFile = target(root, wikiIndex);
  const wikiEntry = existsSync(wikiFile) && lstatSync(wikiFile).isFile() && readFileSync(wikiFile, "utf8").trim()
    ? wikiIndex
    : slash(project.wiki.root);
  const values: Record<string, string> = {
    project_name: path.basename(root),
    wiki_entry: wikiEntry,
    wiki_docs_entry: slash(path.relative("docs", wikiEntry)),
    standards_entry: content.includes("{{standards_entry}}") ? standardsEntry(root, project.wiki.root, locale, warnings) : "",
    implementation_surface: zh
      ? "登记仓库及其相对位置：\n" + map
      : "Registered repositories and their relative locations:\n" + map,
  };
  const rendered = content.replace(/{{([a-z_]+)}}/g, (_, key) => {
    if (!(key in values)) throw new Error("Unknown template field: " + key);
    return values[key];
  });
  return rendered;
}
function sign(p: Omit<Proposal, "integrity"> | Proposal): string {
  const { integrity: _, ...v } = p as Proposal;
  return hash(JSON.stringify(v));
}
// Merge reviewed keys only. Arrays (including repositories, scopes and commands) replace whole lists.
function mergeConfig(base: Config, patch: Config): Config {
  const isObject = (value: unknown): value is Config => !!value && typeof value === "object" && !Array.isArray(value);
  return { ...base, ...Object.fromEntries(Object.entries(patch).map(([key, value]) => [
    key, Object.hasOwn(base, key) && isObject(base[key]) && isObject(value) ? mergeConfig(base[key], value) : value,
  ])) };
}

function checkVersions(name: string, value: Config, legacy = false) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid manifest: " + name);
  const supported = name === "project" ? (legacy ? [1, 2, 3, 4] : [2, 3, 4]) : [1, 2];
  if (value.schemaVersion !== undefined && !supported.includes(value.schemaVersion))
    throw new Error("Unsupported " + name + " schemaVersion: " + value.schemaVersion);
  if (value.workflowVersion !== undefined && ![1, 2, 3].includes(value.workflowVersion))
    throw new Error("Unsupported " + name + " workflowVersion: " + value.workflowVersion);
}

function checkManifestContent(relative: string, encoded: string) {
  const name = /^\.lumine\/(project|root|managed)\.json$/.exec(relative)?.[1];
  if (name) checkVersions(name, JSON.parse(Buffer.from(encoded, "base64").toString()));
}

function installedManifests(root: string) {
  const read = (name: string) => {
    const file = target(root, ".lumine/" + name + ".json");
    if (!existsSync(file)) return;
    const value = readJson(file);
    checkVersions(name, value);
    return value;
  };
  return { project: read("project"), marker: read("root") ?? {}, managed: read("managed") };
}

export function createProposal(
  input: string,
  options: ProposalOptions = {},
): Proposal {
  const inspect = inspectTarget(input),
    root = inspect.targetRoot;
  const legacy = inspectLegacy(root);
  const { project: installed, marker: oldMarker, managed: installedManaged } = installedManifests(root);
  const current = installed ?? legacy.project;
  if (!installed && legacy.exists) checkVersions("project", current, true);
  if (installed && legacy.exists) {
    const { migrationId } = oldMarker;
    if (!migrationId || typeof migrationId !== "string") throw new Error("Conflicting active roots; recover the incomplete migration first.");
    const previousProposal = target(root, `.lumine-migrations/${migrationId}/proposal.json`);
    if (!existsSync(previousProposal)) throw new Error("Conflicting active roots: migration identity has no recovery proposal.");
    const previous = readJson(previousProposal) as Proposal;
    if (previous.targetRoot !== root || previous.proposalId !== migrationId || sign(previous) !== previous.integrity) throw new Error("Conflicting active roots: migration identity mismatch.");
  }
  const overrides = options.overrides ?? {};
  const custom = overrides[".lumine/project.json"] !== undefined
    ? JSON.parse(Buffer.from(overrides[".lumine/project.json"], "base64").toString()) : undefined;
  const locale = options.locale ?? custom?.locale ?? current.locale ?? "en";
  if (!["zh-CN", "en"].includes(locale))
    throw new Error("locale must be zh-CN or en");
  const adapters =
    options.adapters === undefined
      ? (custom?.selectedAdapters ?? current.selectedAdapters ?? [])
      : options.adapters === "none"
        ? []
        : [...new Set(options.adapters.split(",").filter(Boolean))];
  if (!Array.isArray(adapters) || adapters.some((x: string) => !isHarnessProduct(x)))
    throw new Error("Unknown adapter");
  checkAdapterFiles(SKILL_ROOT, adapters, true);
  const proposalId = randomUUID();
  // Discovery alone must not register a child repository or expand its watch scope.
  let project: Config = convertLegacyProject(current, []);
  if (installed && current.modules !== undefined) project.modules = current.modules;
  Object.assign(project, {
    schemaVersion: current.schemaVersion === 4 || current.schemaVersion === 3 ? current.schemaVersion : 2,
    workflowVersion: 3,
    locale,
    topology: current.topology ?? inspect.topology,
    selectedAdapters: adapters,
  });
  if (options.modules)
    project.modules = options.modules
      .split(",")
      .filter((x) => x !== "generated");
  if (custom !== undefined) {
    if (!custom || typeof custom !== "object" || Array.isArray(custom) ||
        (custom.locale !== undefined && custom.locale !== locale) ||
        (custom.schemaVersion !== undefined && custom.schemaVersion !== project.schemaVersion) ||
        (custom.workflowVersion !== undefined && custom.workflowVersion < current.workflowVersion))
      throw new Error("Config override must match proposal language and version");
    project = mergeConfig(project, custom);
    project.selectedAdapters = adapters;
  }
  // Validate references with the Runtime without dropping project-specific extension keys.
  const parsed = parseProjectConfig(root, project, options.openArtifactDir);
  project.wiki ??= parsed.wiki;
  project.wiki.root ??= parsed.wiki.root;
  project.design = parsed.design;
  const previous = installedManaged ? (installedManaged.files ?? {}) : legacy.managed;
  const unchanged = (rel: string, before: string) => {
    const meta = previous[rel];
    if (!meta?.hash || meta.source !== "lumine-harness") return false;
    if (meta.hash === before) return true;
    // Git can check out v4.4 text with CRLF. Never normalize the reader, binary data or CAS inputs.
    if (rel.startsWith(READER_ROOT + "/")) return false;
    const bytes = readFileSync(target(root, rel));
    if (bytes.includes(0) || !bytes.includes("\r\n")) return false;
    const text = bytes.toString("utf8");
    return Buffer.from(text).equals(bytes) && hash(Buffer.from(text.replace(/\r\n/g, "\n"))) === meta.hash;
  };
  const operations: Operation[] = [];
  const warnings: string[] = [];
  if (inspect.skippedDirectories.length) warnings.push(locale === "zh-CN"
    ? "未能读取以下目录，探测结果不完整 " + inspect.skippedDirectories.join(", ")
    : "Inspection is incomplete. Could not read " + inspect.skippedDirectories.join(", "));
  if (project.topology !== inspect.topology) warnings.push(locale === "zh-CN"
    ? `沿用显式 topology ${project.topology}。探测结果为 ${inspect.topology}，请核对实际形态。`
    : `Using configured topology ${project.topology}. Inspect reported ${inspect.topology}. Verify the actual project structure.`);
  const unregistered = inspect.childRepositories.filter((relative) => !project.repositories.some((repo: Config) => repo.path === relative));
  if (unregistered.length) warnings.push(locale === "zh-CN"
    ? "发现未登记的子仓，请核对归属与授权范围后再登记 " + unregistered.join(", ")
    : "Check ownership and permissions before registering these detected child repositories " + unregistered.join(", "));
  const guides = target(root, slash(path.join(project.wiki.root, "guides")));
  if (existsSync(guides)) warnings.push(locale === "zh-CN"
    ? "请对照已有授权核对 guides 中哪些指南按任务必读。"
    : "Check existing authorizations to decide which guides are required for each task.");
  const add = (
    rel: string,
    body: Uint8Array,
    source?: string,
    mode = 0o644,
    force = false,
  ) => {
    const before = fingerprint(target(root, rel));
    const after = hash(body);
    let action: Operation["action"] = "write";
    // A matching template alone does not grant ownership of a project-maintained index.
    if (before && !force && (before !== after || rel.startsWith("docs/"))) {
      if (unchanged(rel, before)) action = "write";
      else if (
        rel.startsWith("docs/") ||
        rel === ".gitignore" ||
        ["AGENTS.md", "ARCHITECTURE.md"].includes(rel) ||
        rel.startsWith(".agents/skills/")
      )
        action = "preserve";
      else action = "conflict";
    }
    const keepContent = before !== after || rel === ".lumine/project.json";
    operations.push({
      path: rel,
      action,
      before,
      after,
      ...(keepContent ? { content: Buffer.from(body).toString("base64") } : {}),
      mode,
      source,
      sourceHash: source ? (fingerprint(source) ?? undefined) : undefined,
    });
  };
  // --bundle-reader remains a compatible spelling of the default.
  const reader = options.sourceSelfUse ? undefined : readerBundle(SKILL_ROOT, "assets/wiki-reader");
  const order = (key: string) => key === READER_ROOT + "/manifest.json" ? 3 :
    key === READER_ROOT + "/index.html" ? 2 : key === READER_ROOT + "/reader.js" ? 1 : 0;
  const distributionFiles = [...sourceMap(locale, adapters, reader)].sort(([a], [b]) => order(a) - order(b));
  const wikiRoot = path.resolve(root, project.wiki.root);
  for (const [rel, f] of distributionFiles) {
    if (options.sourceSelfUse && (rel.startsWith(".agents/skills/") || rel.startsWith(".lumine/"))) continue;
    // A custom Wiki can own docs/README.md itself. Never seed over Wiki content.
    if (rel.startsWith("docs/") && path.resolve(root, rel).startsWith(wikiRoot + path.sep)) continue;
    if (!existsSync(f)) throw new Error("Missing distribution asset: " + rel);
    let body = readFileSync(f);
    if (rel === "AGENTS.md" || rel === "ARCHITECTURE.md" || rel === "docs/README.md") {
      body = Buffer.from(
        renderRootTemplate(body.toString(), root, project, locale, warnings),
      );
    }
    add(rel, body, f, rel.endsWith("/cli") ? 0o755 : 0o644);
  }
  if (options.sourceSelfUse) add(".lumine/cli", Buffer.from('#!/usr/bin/env bash\nset -euo pipefail\nLUMINE_SOURCE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"\nexec "$LUMINE_SOURCE_ROOT/skills/lumine-harness/assets/harness/cli" "$@"\n'), undefined, 0o755, true);
  for (const [rel, content] of Object.entries(overrides)) {
    if (rel !== slash(path.relative(root, target(root, rel)))) throw new Error("Non-canonical override path: " + rel);
    if (rel === READER_SOURCE || rel.startsWith(READER_ROOT + "/")) throw new Error("Use the distribution reader unchanged: " + rel);
    checkManifestContent(rel, content);
    if (
      [
        ".gitignore",
        ".gitattributes",
        ".lumine/project.json",
        ".lumine/root.json",
        ".lumine/managed.json",
      ].includes(rel)
    )
      continue;
    const i = operations.findIndex((o) => o.path === rel);
    const body = Buffer.from(content, "base64");
    const source = i >= 0 && operations[i].after === hash(body) ? operations[i].source : undefined;
    if (i >= 0 && rel.startsWith(".lumine/adapters/") && !source)
      throw new Error("Keep the selected adapter runtime intact: " + rel);
    if (i >= 0) operations.splice(i, 1);
    add(rel, body, source, 0o644, true);
  }
  const ignoreFile = target(root, ".gitignore");
  const ignore = overrides[".gitignore"] !== undefined
    ? Buffer.from(overrides[".gitignore"], "base64").toString("utf8")
    : existsSync(ignoreFile) ? readFileSync(ignoreFile, "utf8") : "";
  const newline = ignore.includes("\r\n") ? "\r\n" : "\n";
  const missing = missingProtections(ignore);
  if (adapters.includes("qoder")) {
    if (!ignore.split(/\r?\n/).includes("/" + QODER_LOCAL) || !ignoreRules().add(ignore).ignores(QODER_LOCAL))
      missing.push("/" + QODER_LOCAL);
    if (inspect.hasGit && git(root, ["ls-files", "--", QODER_LOCAL]))
      warnings.push(QODER_LOCAL + (locale === "zh-CN" ? " 已被 Git 跟踪，请核对个人配置，升级不会修改它。" :
        " is already tracked. Review the personal settings separately. The upgrade will leave them untouched."));
  }
  const updated = !missing.length ? ignore
    : ignore + (ignore && !ignore.endsWith("\n") ? newline : "") + missing.join(newline) + newline;
  add(".gitignore", Buffer.from(updated), undefined, 0o644, true);
  if (reader) {
    const attrs = target(root, ".gitattributes");
    const existing = overrides[".gitattributes"] !== undefined
      ? Buffer.from(overrides[".gitattributes"], "base64").toString()
      : existsSync(attrs) ? readFileSync(attrs, "utf8") : "";
    const rules = [
      "/.lumine/wiki-reader/** -text -filter -ident -working-tree-encoding -whitespace linguist-generated=true",
      "/.lumine/cli text eol=lf",
      "/.lumine/.gitignore text eol=lf",
      ...operations.filter(op => !!op.source && op.action === "write" && ["AGENTS.md", "docs/README.md", "docs/plans/README.md"].includes(op.path))
        .map(op => "/" + op.path + " text eol=lf"),
      "/.lumine/root.json text eol=lf",
      "/.lumine/project.json text eol=lf",
      "/.lumine/managed.json text eol=lf",
      "/.lumine/adapter-capabilities.json text eol=lf",
      "/.lumine/*.mjs text eol=lf",
      "/.lumine/vendor/*.mjs text eol=lf",
      "/.lumine/THIRD-PARTY-LICENSES.txt text eol=lf",
      ...["core", "adapters", "wiki", "writing-guides"].map(dir => "/.lumine/" + dir + "/** text eol=lf"),
      ...["plan", "design", "run", "knowledge"].map(name => "/.agents/skills/lumine-" + name + "/** text eol=lf"),
      ...adapters.flatMap((name: string) => {
        const entry = isHarnessProduct(name) ? ROOT_ADAPTER_ENTRIES[name] : undefined;
        return entry ? ["/" + entry.target + " text eol=lf"] : [];
      }),
    ].filter(rule => !existing.split(/\r?\n/).includes(rule));
    const ending = existing.includes("\r\n") ? "\r\n" : "\n";
    const result = !rules.length ? existing : existing + (existing && !existing.endsWith("\n") ? ending : "") + rules.join(ending) + ending;
    add(".gitattributes", Buffer.from(result), undefined, 0o644, true);
    if (!inspect.hasGit) warnings.push(locale === "zh-CN"
      ? "请从当前根目录交付 .lumine、项目入口和 Skill。子仓检出不会携带父目录资源。"
      : "Distribute .lumine, project entries and Skills from this root. Child checkouts do not include parent files.");
    else {
      const ignored = ignoredDeliveryFiles(root, operations);
      if (ignored.length) warnings.push((locale === "zh-CN" ? "Git 忽略了交付文件。请仅为必要文件调整规则后再收尾 " :
        "Git ignores required files. Review narrow exceptions before finalization ") + ignored.join(", "));
    }
  }
  add(
    ".lumine/project.json",
    Buffer.from(json(project)),
    undefined,
    0o644,
    true,
  );
  const marker = {
    ...oldMarker,
    schemaVersion: 2,
    kind: "lumine-root",
    projectId: oldMarker.projectId ?? randomUUID(),
    distributionVersion: "4.5.1",
    instructions: "AGENTS.md",
    skills: ".agents/skills",
    ...(options.sourceSelfUse ? { runtime: "skills/lumine-harness/assets/harness" } : {}),
    migrationId: proposalId,
    migrationStatus: "applied",
  };
  add(".lumine/root.json", Buffer.from(json(marker)), undefined, 0o644, true);
  // The previous per-machine pointer is intentionally left untouched for rollback.
  for (const [rel, body] of convertLegacySessions(root)) {
    if (!existsSync(target(root, rel))) add(rel, Buffer.from(body));
  }
  // These documents may hold project rules. Installer ownership alone does not
  // establish that unique content and active references have been reconciled.
  const reviewedRetirements = new Set(options.reviewedRetirements ?? []);
  for (const rel of RETIRED_DOCUMENT_SEEDS) {
    if (operations.some((operation) => operation.path === rel)) continue;
    let before: string | null;
    try { before = fingerprint(target(root, rel)); }
    catch {
      warnings.push(locale === "zh-CN"
        ? `保留 ${rel}：无法安全核对文件类型或路径；请检查原件并完成资料归位，不自动退休。`
        : `Preserve ${rel}: its path or file type cannot be assessed safely. Inspect and reconcile the original; it will not be retired automatically.`);
      continue;
    }
    if (!before) continue;
    const reviewed = reviewedRetirements.has(rel);
    operations.push({ path: rel, action: reviewed ? "delete" : "preserve", before, after: reviewed ? null : before });
    if (!reviewed) warnings.push(locale === "zh-CN"
      ? `保留 ${rel}：先归位有效内容并修复活动引用，再将该路径加入 --reviewed-retirements；受管默认文件也不自动删除。`
      : `Preserve ${rel}: reconcile valid content and repair active references, then include this path in --reviewed-retirements. Even an unchanged managed default is not deleted automatically.`);
  }
  for (const rel of legacyRetirements(root, options.reviewedRetirements)) {
    if (operations.some((o) => o.path === rel)) continue;
    operations.push({
      path: rel,
      action: "delete",
      before: fingerprint(target(root, rel)),
      after: null,
    });
  }
  const oldPlugin = ".opencode/plugins/harness.mjs";
  if (previous[oldPlugin]?.source === "lumine-harness" && !operations.some(op => op.path === oldPlugin)) {
    const before = fingerprint(target(root, oldPlugin));
    if (before) operations.push({ path: oldPlugin, action: unchanged(oldPlugin, before) ? "delete" : "conflict", before, after: null });
  }
  for (const [adapter, entry] of Object.entries(ROOT_ADAPTER_ENTRIES)) {
    if (!entry) continue;
    const rel = entry.target;
    if (adapters.includes(adapter) || operations.some((o) => o.path === rel))
      continue;
    const meta = previous[rel];
    const wasSelected = Array.isArray(current.selectedAdapters) && current.selectedAdapters.includes(adapter);
    if (!wasSelected && meta?.source !== "lumine-harness") continue;
    const before = fingerprint(target(root, rel));
    if (!before) continue;
    const ownedAndUnchanged = unchanged(rel, before);
    operations.push({ path: rel, action: ownedAndUnchanged ? "delete" : "conflict", before, after: null });
    if (!ownedAndUnchanged) warnings.push(locale === "zh-CN"
      ? `取消选择 ${adapter} 时保留 ${rel}：文件已修改或缺少安装器所有权记录。请通过已审阅的提案覆盖指定最终内容，仅移除 Lumine 入口并保留其他设置。`
      : `Deselecting ${adapter} preserves ${rel}: the file was modified or has no installer ownership record. Supply a reviewed proposal override containing the final configuration, removing only the Lumine entry and preserving other settings.`);
  }
  for (const [rel, meta] of Object.entries(previous) as [string, any][]) {
    if (
      operations.some((o) => o.path === rel) ||
      !rel.startsWith(".lumine/") ||
      (rel.startsWith(READER_ROOT + "/") && meta?.source !== "lumine-harness") ||
      rel.startsWith(".lumine/wiki-state/") ||
      rel === ".lumine/wiki.lock.json" ||
      rel === ".lumine/wiki-navigation.json" ||
      rel === ".lumine/wiki-aliases.json" ||
      rel.startsWith(".lumine/tasks/") ||
      rel.startsWith(".lumine/project-checks/") ||
      rel.startsWith(".lumine/local/")
    )
      continue;
    const before = fingerprint(target(root, rel));
    if (before && unchanged(rel, before))
      operations.push({ path: rel, action: "delete", before, after: null });
  }
  for (const rel of legacyRetirementConflicts(
    root,
    options.reviewedRetirements,
  ))
    operations.push({
      path: rel,
      action: "conflict",
      before: fingerprint(target(root, rel)),
      after: null,
    });
  const transition = legacyTransition(
    root,
    adapters,
    options.reviewedLegacyFiles,
  );
  for (const [rel, body] of Object.entries(transition.bridges))
    add(
      rel,
      Buffer.from(body),
      undefined,
      rel.endsWith("/cli") ? 0o755 : 0o644,
      true,
    );
  // Maintenance conversion is planned with the same backup/CAS/recovery contract as installation.
  // Project knowledge remains an asset, never a distribution-owned file.
  const knowledgeMode: NonNullable<Proposal["knowledgeMode"]> = !legacy.exists && oldMarker.kind === "lumine-root" && oldMarker.schemaVersion === 2 && hasCurrentKnowledgeFormat(root) ? "preserve" : "convert";
  if (knowledgeMode === "preserve") verifyPreservedKnowledge(root);
  const conversions = knowledgeMode === "convert" ? [planKnowledgeMigration(root, project.wiki.root)] : [];
  for (const conversion of conversions) {
    for (const issue of conversion.issues) {
      warnings.push(`${issue.code}: ${issue.path}: ${issue.message}`);
      if (!operations.some((op) => op.path === issue.path)) operations.push({ path: issue.path, action: "conflict", before: fingerprint(target(root, issue.path)), after: null });
    }
    for (const change of conversion.changes) {
      if (operations.some((op) => op.path === change.path)) throw new Error("Migration ownership conflict: " + change.path);
      operations.push({ path: change.path, action: "write", before: change.beforeHash, after: change.afterHash, content: Buffer.from(change.content).toString("base64"), mode: 0o644 });
    }
  }
  const managed = {
    schemaVersion: 2,
    files: {
      ...Object.fromEntries(operations
        .filter(
          (o) =>
            o.action === "write" &&
            (!!o.source ||
              o.path === ".lumine/project.json" ||
              o.path === ".lumine/root.json") &&
            !o.path.startsWith(".lumine/tasks/") &&
            !o.path.startsWith(".lumine/wiki-state/") &&
            !o.path.startsWith(".lumine/local/"),
        )
        .map((o) => [o.path, { hash: o.after, source: "lumine-harness" }])),
    },
  };
  add(
    ".lumine/managed.json",
    Buffer.from(json(managed)),
    undefined,
    0o644,
    true,
  );
  if (knowledgeMode === "preserve") {
    for (const op of operations) {
      if (writesPreservedKnowledge(root, project.wiki.root, op)) {
        warnings.push("KNOWLEDGE_PRESERVE_CONFLICT: " + op.path);
        op.action = "conflict";
      }
    }
  }
  const mode = options.mode ?? (legacy.exists ? "migrate" : "adopt");
  const routine = mode === "upgrade" && !!installed && oldMarker.migrationStatus === "complete" && knowledgeMode === "preserve" && !legacy.exists &&
    !Object.keys(transition.bridges).length;
  const requiresHostVerification = project.selectedAdapters.length > 0 && !routine;
  const p: Proposal = {
    schemaVersion: 2,
    legacy: transition,
    proposalId,
    targetRoot: root,
    mode,
    locale,
    createdAt: new Date().toISOString(),
    project,
    inspect,
    operations,
    requiresHostVerification,
    ...(reader ? { reader: { directory: READER_ROOT, files: reader.files.size, bytes: reader.size, manifestHash: reader.hash } } : {}),
    knowledgeMode,
    integrity: "",
    warnings: [
      ...(legacy.exists
        ? [
            locale === "zh-CN" ? "历史文档保留，项目专有约束通过已审阅内容转换。迁移完成前需要刷新宿主并核实新入口的实际调用。" : "Historical documents are preserved; project-specific workflow and Skill constraints require reviewed conversion. Host configuration must be refreshed before finalization.",
          ]
        : []),
      ...warnings,
    ],
  };
  p.integrity = sign(p);
  return p;
}
function recoveryDir(p: Proposal) {
  return target(p.targetRoot, ".lumine-migrations/" + p.proposalId);
}
function writesPreservedKnowledge(root: string, wikiRoot: string, op: Operation): boolean {
  return (op.action === "delete" || op.action === "write") &&
    (op.path.startsWith(".lumine/wiki-state/") || op.path === ".lumine/wiki.lock.json" ||
      inside(path.resolve(root, wikiRoot), path.resolve(root, op.path)));
}
function verify(p: Proposal, checkSources = true) {
  if (p.schemaVersion !== 2 || sign(p) !== p.integrity)
    throw new Error("Proposal integrity mismatch");
  if (p.knowledgeMode !== undefined && !["preserve", "convert"].includes(p.knowledgeMode)) throw new Error("Unknown proposal knowledge mode");
  if (p.knowledgeMode === "preserve" && p.operations.some((op) => writesPreservedKnowledge(p.targetRoot, p.project.wiki.root, op))) throw new Error("KNOWLEDGE_PRESERVE_CONFLICT: a runtime-only upgrade cannot rewrite Wiki content or state");
  if (realpathSync(p.targetRoot) !== p.targetRoot)
    throw new Error("Project identity changed");
  if (checkSources) {
    const current = installedManifests(p.targetRoot).project;
    const proposed = parseProjectConfig(p.targetRoot, p.project);
    if (p.project.schemaVersion === undefined || (current &&
        (proposed.schemaVersion < current.schemaVersion || proposed.workflowVersion < current.workflowVersion)))
      throw new Error("Project format downgrade. Recreate the proposal with a compatible manager.");
  }
  const seen = new Set<string>();
  for (const op of p.operations) {
    const file = target(p.targetRoot, op.path);
    if (checkSources && seen.has(file)) throw new Error("Duplicate proposal operation: " + op.path);
    seen.add(file);
    if (op.content && hash(Buffer.from(op.content, "base64")) !== op.after)
      throw new Error("Invalid operation content");
    if (checkSources && op.content && op.action === "write") checkManifestContent(op.path, op.content);
    if (checkSources && op.source && fingerprint(op.source) !== op.sourceHash)
      throw new Error("Distribution changed: " + op.path);
  }
  for (const [rel, expected] of Object.entries(p.retainedReaderAssets ?? {})) {
    if (!RETAINED_READER_ASSET.test(rel) || !/^[a-f0-9]{64}$/.test(expected))
      throw new Error("Invalid retained reader asset: " + rel);
    target(p.targetRoot, rel);
  }
}
function verifyRetainedReaderAssets(p: Proposal): void {
  for (const [rel, expected] of Object.entries(p.retainedReaderAssets ?? {})) {
    if (fingerprint(target(p.targetRoot, rel)) !== expected)
      throw new Error("Retained reader asset changed: " + rel);
  }
}
interface Journal {
  proposalId: string;
  status: string;
  applied: string[];
  backups: Record<string, { content: string; mode: number } | null>;
  hostEvidence?: unknown;
  appliedAt?: string;
  finalized?: Record<string, string>;
}
function hasCurrentKnowledgeFormat(root: string): boolean {
  const lockfile = target(root, ".lumine/wiki.lock.json");
  if (existsSync(lockfile)) {
    try {
      const value = readJson(lockfile);
      return value.schemaVersion === 1;
    } catch { return false; }
  }
  const marker = target(root, ".lumine/wiki-state/format.json");
  if (!existsSync(marker)) return false;
  try {
    const value = readJson(marker);
    return value.schemaVersion === 1 && value.knowledgeFormat === 3;
  } catch { return false; }
}
function verifyPreservedKnowledge(root: string): void {
  if (!hasCurrentKnowledgeFormat(root)) throw new Error("KNOWLEDGE_FORMAT_CHANGED: the runtime-only proposal requires the established knowledge format; preserve it and inspect the change.");
}
// The maintenance writer shares the Wiki writer lock. Re-scan even when a format
// marker exists: proposals and partially applied migrations are not snapshots of
// files created later, and an old pending journal must be recovered before upgrade.
function verifyKnowledgeInputs(p: Proposal, requireComplete = false) {
  if (p.knowledgeMode === "preserve") { verifyPreservedKnowledge(p.targetRoot); return; }
  const plan = planKnowledgeMigration(p.targetRoot, p.project.wiki.root);
  if (plan.issues.length) {
    const issue = plan.issues[0];
    throw new Error(`${issue.code}: ${issue.path}: ${issue.message}`);
  }
  for (const change of plan.changes) {
    const operation = p.operations.find((op) => op.path === change.path);
    if (requireComplete || operation?.action !== "write" || operation.before !== change.beforeHash || operation.after !== change.afterHash)
      throw new Error(`KNOWLEDGE_PROPOSAL_STALE: ${change.path}: recover or roll back the current proposal before reviewing newly required conversion.`);
  }
}

export function applyProposal(
  proposalFile: string,
  options: {
    failAfter?: number;
    failAfterWrite?: number;
    failAfterIgnore?: boolean;
  } = {},
) {
  const p = JSON.parse(readFileSync(proposalFile, "utf8")) as Proposal;
  verify(p);
  return withWikiLock(p.targetRoot, () => applyVerifiedProposal(p, options));
}
function applyVerifiedProposal(p: Proposal, options: { failAfter?: number; failAfterWrite?: number; failAfterIgnore?: boolean }) {
  if (p.operations.some((o) => o.action === "conflict"))
    throw new Error(
      "Proposal contains conflicts; supply reviewed overrides before applying.",
    );
  const dir = recoveryDir(p),
    jf = path.join(dir, "journal.json");
  const journal: Journal = existsSync(jf)
    ? (readJson(jf) as Journal)
    : {
        proposalId: p.proposalId,
        status: "applying",
        applied: [],
        backups: {},
      };
  verifyKnowledgeInputs(p, journal.status === "complete");
  verifyRetainedReaderAssets(p);
  if (journal.status === "complete")
    return { status: "complete", proposalId: p.proposalId, backupDir: dir };
  // Validate all affected files before writing; tolerate only original or precisely applied content.
  for (const op of p.operations) {
    if (op.action === "preserve") continue;
    const current = fingerprint(target(p.targetRoot, op.path));
    if (current !== op.before && current !== op.after)
      throw new Error("Target changed: " + op.path);
  }

  // Persist the original ignore rules before mutation; no project source bytes are saved until recovery is ignored.
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const ignored = p.operations.find((o) => o.path === ".gitignore");
  if (ignored?.content && !(".gitignore" in journal.backups)) {
    const original = target(p.targetRoot, ".gitignore");
    journal.backups[".gitignore"] = ignored.before
      ? {
          content: readFileSync(original).toString("base64"),
          mode: lstatSync(original).mode & 0o777,
        }
      : null;
    atomic(jf, Buffer.from(json(journal)), 0o600);
  }
  if (
    ignored?.content &&
    fingerprint(target(p.targetRoot, ".gitignore")) === ignored.before
  ) {
    atomic(
      target(p.targetRoot, ".gitignore"),
      Buffer.from(ignored.content, "base64"),
    );
    if (options.failAfterIgnore)
      throw new Error("Injected interruption after ignore write");
    journal.applied.push(".gitignore");
    atomic(jf, Buffer.from(json(journal)), 0o600);
  }
  atomic(path.join(dir, "proposal.json"), Buffer.from(json(p)), 0o600);
  for (const op of p.operations) {
    if (op.action === "preserve") continue;
    if (op.before === op.after && op.path !== ".lumine/project.json") continue;
    const file = target(p.targetRoot, op.path);
    if (!(op.path in journal.backups)) {
      journal.backups[op.path] = existsSync(file)
        ? {
            content: readFileSync(file).toString("base64"),
            mode: lstatSync(file).mode & 0o777,
          }
        : null;
    }
  }
  atomic(jf, Buffer.from(json(journal)), 0o600);
  if (p.legacy) backupLegacy(p.targetRoot, dir, p.legacy.before);
  let count = 0;
  // The format marker is a commit indicator, not permission to skip residual conversion.
  const writes = [...p.operations].sort((a, b) => Number(a.path === ".lumine/wiki-state/format.json") - Number(b.path === ".lumine/wiki-state/format.json"));
  for (const op of writes) {
    if (op.action === "preserve") continue;
    const file = target(p.targetRoot, op.path);
    if (fingerprint(file) !== op.after) {
      if (op.action === "delete") rmSync(file);
      else atomic(file, Buffer.from(op.content!, "base64"), op.mode);
    }
    if (
      options.failAfterWrite !== undefined &&
      count + 1 === options.failAfterWrite
    )
      throw new Error("Injected interruption after target write");
    if (!journal.applied.includes(op.path)) journal.applied.push(op.path);
    count++;
    if (options.failAfter !== undefined && count === options.failAfter) {
      atomic(jf, Buffer.from(json(journal)), 0o600);
      throw new Error("Injected migration interruption");
    }
  }
  verifyKnowledgeInputs(p, true);
  pruneRetiredSkillDirectories(p.targetRoot);
  const needsHostVerification = p.requiresHostVerification ?? p.project.selectedAdapters.length > 0;
  journal.appliedAt ??= new Date().toISOString();
  journal.status = needsHostVerification
    ? "awaiting_host_verification"
    : "applied";
  atomic(jf, Buffer.from(json(journal)), 0o600);
  return {
    status: journal.status,
    proposalId: p.proposalId,
    backupDir: dir,
    preserved: p.operations
      .filter((o) => o.action === "preserve")
      .map((o) => o.path),
  };
}
export function rollbackProposal(proposalFile: string) {
  const p = JSON.parse(readFileSync(proposalFile, "utf8")) as Proposal;
  verify(p, false);
  return withWikiLock(p.targetRoot, () => rollbackVerifiedProposal(p));
}
function rollbackVerifiedProposal(p: Proposal) {
  verifyRetainedReaderAssets(p);
  const dir = recoveryDir(p),
    jf = path.join(dir, "journal.json"),
    j = readJson(jf) as Journal;
  // Storage must be rolled back by its own exact-byte recovery operation before
  // reinstalling a Runtime whose original project contract predates the active writer fence.
  const currentConfig = target(p.targetRoot, ".lumine/project.json");
  const originalConfig = j.backups[".lumine/project.json"];
  const configOperation = p.operations.find(op => op.path === ".lumine/project.json");
  if (originalConfig && hash(Buffer.from(originalConfig.content, "base64")) !== configOperation?.before) throw new Error("STORAGE_ROLLBACK_CONFIG_BACKUP_INVALID: preserve the recovery journal and restore its verified configuration backup before rollback.");
  const originalSchema = originalConfig ? JSON.parse(Buffer.from(originalConfig.content, "base64").toString("utf8")).schemaVersion : undefined;
  const currentSchema = existsSync(currentConfig) ? readJson(currentConfig).schemaVersion : undefined;
  if ((currentSchema === 3 || currentSchema === 4) && (originalSchema ?? 0) < currentSchema && fingerprint(currentConfig) !== configOperation?.before) {
    throw new Error(`STORAGE_ROLLBACK_REQUIRED: use wiki storage recover <operation-id> --rollback before reinstalling an older Runtime that cannot write schema ${currentSchema}.`);
  }
  // The signed proposal determines whether this is preservation or one-time
  // legacy conversion; never reselect the mode from partially written files.
  if (p.knowledgeMode === "preserve") verifyKnowledgeInputs(p);
  else {
    const knowledge = planKnowledgeMigration(p.targetRoot, p.project.wiki.root);
    const recovery = knowledge.issues.find((issue) => issue.code === "KNOWLEDGE_RECOVERY_REQUIRED");
    if (recovery) throw new Error(`${recovery.code}: ${recovery.path}: ${recovery.message}`);
  }
  const conflicts: string[] = [];
  for (const op of [...p.operations].reverse()) {
    if (!(op.path in j.backups)) continue;
    const f = target(p.targetRoot, op.path),
      current = fingerprint(f);
    if (current === op.before) continue;
    // Finalization intentionally removed these files; restoreLegacy validates
    // their original backups below. Missing files are not later user edits here.
    if (current === null && p.legacy?.bridges[op.path] &&
        (j.status === "complete" || j.status === "finalizing")) continue;
    if (current !== op.after && current !== j.finalized?.[op.path]) {
      conflicts.push(op.path);
      continue;
    }
    const b = j.backups[op.path];
    if (b) {
      let body = Buffer.from(b.content, "base64");
      if (hash(body) !== op.before) {
        conflicts.push(op.path);
        continue;
      }
      if (
        op.path === ".gitignore" &&
        missingProtections(body.toString()).includes(".lumine-migrations/")
      )
        body = Buffer.from(body.toString() + "\n.lumine-migrations/\n");
      atomic(f, body, b.mode);
    } else if (op.path === ".gitignore")
      atomic(f, Buffer.from(".lumine-migrations/\n"));
    else if (existsSync(f)) rmSync(f);
  }
  if (p.legacy)
    conflicts.push(
      ...restoreLegacy(p.targetRoot, dir, p.legacy.before, p.legacy.bridges),
    );
  j.status = conflicts.length ? "rollback_conflicts" : "rolled_back";
  atomic(jf, Buffer.from(json(j)), 0o600);
  return { status: j.status, conflicts };
}
export function finalizeProposal(proposalFile: string, evidenceFile?: string) {
  const p = JSON.parse(readFileSync(proposalFile, "utf8")) as Proposal;
  verify(p, false);
  return withWikiLock(p.targetRoot, () => finalizeVerifiedProposal(p, evidenceFile));
}
function finalizeVerifiedProposal(p: Proposal, evidenceFile?: string) {
  verifyRetainedReaderAssets(p);
  const dir = recoveryDir(p),
    jf = path.join(dir, "journal.json"),
    j = readJson(jf) as Journal;
  if (!["applied", "awaiting_host_verification", "finalizing", "complete"].includes(j.status))
    throw new Error("Migration application is incomplete; resume the proposal before finalization.");
  verifyKnowledgeInputs(p, true);
  if (j.status === "complete")
    return { status: "complete", proposalId: p.proposalId };
  const ignore = target(p.targetRoot, ".gitignore");
  const ignoreBody = existsSync(ignore) ? readFileSync(ignore, "utf8") : "";
  const missing = missingProtections(ignoreBody, false);
  if (p.reader && p.project.selectedAdapters.includes("qoder") && !ignoreRules().add(ignoreBody).ignores(QODER_LOCAL))
    missing.push(QODER_LOCAL);
  if (missing.length) throw new Error("Restore .gitignore protection before finalization: " + missing.join(", "));
  const needsHostVerification = p.requiresHostVerification ?? p.project.selectedAdapters.length > 0;
  checkDelivery(p);
  if (needsHostVerification || evidenceFile) {
    if (!evidenceFile)
      throw new Error("Real host evidence is required for selected adapters");
    const evidence = readJson(evidenceFile);
    const optional = p.reader && !needsHostVerification;
    if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) throw new Error("Invalid host evidence");
    if (p.reader && Object.keys(evidence).some(key => !p.project.selectedAdapters.includes(key)))
      throw new Error("Host evidence is not for a selected adapter");
    for (const adapter of optional ? Object.keys(evidence) : p.project.selectedAdapters) {
      const e = evidence[adapter];
      if (typeof e?.sessionId !== "string" || !e.sessionId.trim() || e.sessionId === "unknown" || typeof e.observedAt !== "string" || typeof e.artifact !== "string" || !e.artifact)
        throw new Error("Missing host evidence: " + adapter);
      const observedAt = Date.parse(e.observedAt);
      const appliedAt = Date.parse(j.appliedAt ?? "");
      if (!Number.isFinite(observedAt) || !Number.isFinite(appliedAt) ||
          observedAt < appliedAt || observedAt > Date.now() + 60000)
        throw new Error("Host evidence must be observed after this proposal was applied");
      const artifact = target(p.targetRoot, e.artifact);
      if (!existsSync(artifact)) throw new Error("Host evidence file missing");
      const payload = readJson(artifact);
      if (p.reader && isHarnessProduct(adapter) && artifact === observationFilePath(p.targetRoot, adapter)) {
        const result = verifyRuntimeEvidence(p.targetRoot, adapter);
        if (result.status !== "runtime_observed" || !payload.events.some((event: Config) =>
          event.sessionIdHash === hash(e.sessionId) && Date.parse(event.at) === observedAt &&
          Date.now() - observedAt <= 7 * 86400000))
          throw new Error("Host observation does not match project/session/time");
        continue;
      }
      if (p.reader) throw new Error("Use the project observation file for " + adapter);
      if (
        payload.product !== adapter ||
        payload.sessionId !== e.sessionId ||
        payload.schemaVersion !== 2 ||
        payload.harnessRoot !== p.targetRoot
      )
        throw new Error("Host evidence does not match project/session");
    }
    j.hostEvidence = evidence;
  }
  for (const op of p.operations) {
    if (
      op.action === "preserve" ||
      (!op.source &&
        ![".lumine/project.json", ".lumine/root.json", ".lumine/managed.json", ".lumine/cli", READER_SOURCE].includes(op.path) &&
        !(p.reader && (isAdapterEntry(op.path) || op.path === ".gitattributes" || op.path.startsWith(".lumine/adapters/"))) &&
        !p.legacy?.bridges[op.path])
    )
      continue;
    const actual = fingerprint(target(p.targetRoot, op.path));
    if (
      actual !== op.after &&
      actual !== j.finalized?.[op.path] &&
      !(
        j.status === "finalizing" &&
        p.legacy?.bridges[op.path] &&
        actual === null
      )
    )
      throw new Error("Finalization input changed: " + op.path);
  }
  // Sessions and knowledge are live project assets: real host verification may advance them.
  // Verify their new contract, not the old migration bytes; rollback remains compare-and-swap.
  for (const op of p.operations) {
    if (op.action !== "write") continue;
    if (op.path.startsWith(".lumine/local/runtime/sessions/")) {
      const session = readJson(target(p.targetRoot, op.path));
      if (session.statusProtocolVersion !== 2) throw new Error("Session conversion is incomplete: " + op.path);
    }
    if (op.path === ".lumine/wiki-state/format.json") {
      const format = readJson(target(p.targetRoot, op.path));
      if (format.schemaVersion !== 1 || format.knowledgeFormat !== 3) throw new Error("Knowledge conversion is incomplete");
    }
  }
  j.status = "finalizing";
  atomic(jf, Buffer.from(json(j)), 0o600);
  if (p.legacy)
    finishLegacy(
      p.targetRoot,
      dir,
      p.legacy.before,
      p.legacy.bridges,
      p.legacy.protectedPaths,
    );
  const markerFile = target(p.targetRoot, ".lumine/root.json");
  const marker = { ...readJson(markerFile), migrationStatus: "complete" };
  const markerBody = Buffer.from(json(marker));
  const managedFile = target(p.targetRoot, ".lumine/managed.json");
  const managed = readJson(managedFile);
  managed.files[".lumine/root.json"].hash = hash(markerBody);
  const managedBody = Buffer.from(json(managed));
  j.finalized = {
    ".lumine/root.json": hash(markerBody),
    ".lumine/managed.json": hash(managedBody),
  };
  atomic(jf, Buffer.from(json(j)), 0o600);
  atomic(markerFile, markerBody);
  atomic(managedFile, managedBody);
  j.status = "complete";
  atomic(jf, Buffer.from(json(j)), 0o600);
  return { status: "complete", proposalId: p.proposalId };
}
export interface PruneMigrationsResult {
  targetRoot: string;
  dryRun: boolean;
  keep: number;
  beforeBytes: number;
  afterBytes: number;
  savedBytes: number;
  pruned: string[];
  kept: string[];
  protected: string[];
}

function dirBytes(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) total += dirBytes(full);
    else if (entry.isFile()) total += statSync(full).size;
  }
  return total;
}

/** Safely prunes older completed, rolled-back, or superseded .lumine-migrations/<id> directories while protecting the active migration and any in-progress/conflicted journals. */
export function pruneMigrations(targetRoot: string, options: { keep?: number; dryRun?: boolean } = {}): PruneMigrationsResult {
  const root = realpathSync(path.resolve(targetRoot));
  const keep = Math.max(0, Math.min(100, Number.isInteger(options.keep) ? options.keep! : 3));
  const dryRun = Boolean(options.dryRun);
  const migrationsDir = target(root, ".lumine-migrations");
  if (!existsSync(migrationsDir)) {
    return { targetRoot: root, dryRun, keep, beforeBytes: 0, afterBytes: 0, savedBytes: 0, pruned: [], kept: [], protected: [] };
  }
  const activeMigrationId = existsSync(target(root, ".lumine/root.json"))
    ? (readJson(target(root, ".lumine/root.json")).migrationId as string | undefined) ?? null
    : null;

  const prunable: { name: string; full: string; mtime: number; bytes: number }[] = [];
  const protectedNames: string[] = [];
  let beforeBytes = 0;

  for (const entry of readdirSync(migrationsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const full = path.join(migrationsDir, entry.name);
    const bytes = dirBytes(full);
    beforeBytes += bytes;
    if (entry.name === activeMigrationId) { protectedNames.push(entry.name); continue; }
    const jf = path.join(full, "journal.json");
    if (!existsSync(jf)) { protectedNames.push(entry.name); continue; }
    try {
      const journal = readJson(jf);
      const status = String(journal.status ?? "");
      const isTerminal = status === "complete" || status === "rolled_back";
      const isSupersededApplied = (status === "applied" || status === "awaiting_host_verification") && Boolean(activeMigrationId && entry.name !== activeMigrationId);
      if (isTerminal || isSupersededApplied) {
        prunable.push({ name: entry.name, full, mtime: statSync(jf).mtimeMs, bytes });
      } else {
        protectedNames.push(entry.name);
      }
    } catch {
      protectedNames.push(entry.name);
    }
  }

  prunable.sort((a, b) => b.mtime - a.mtime);
  const kept = prunable.slice(0, keep).map((item) => item.name);
  const toPrune = prunable.slice(keep);
  let savedBytes = 0;
  for (const item of toPrune) {
    if (!dryRun) rmSync(item.full, { recursive: true, force: true });
    savedBytes += item.bytes;
  }
  return {
    targetRoot: root,
    dryRun,
    keep,
    beforeBytes,
    afterBytes: Math.max(0, beforeBytes - savedBytes),
    savedBytes,
    pruned: toPrune.map((item) => item.name),
    kept,
    protected: protectedNames
  };
}

function arg(args: string[], name: string, fallback?: string) {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1];
}
const managerUsage = "Usage: inspect <root> | proposal <root> [--locale zh-CN|en] [--open-artifact-dir <relative-directory>] --output file | upgrade --plan <root> [--open-artifact-dir <relative-directory>] --output file | adopt --proposal file | upgrade --apply --proposal file | resume|rollback|finalize --proposal file | prune-migrations <root> [--keep 3] [--dry-run]";
async function main() {
  const a = process.argv.slice(2),
    command = a.shift();
  if (command === "--help" || command === "help" || a.includes("--help")) {
    process.stdout.write(managerUsage + "\n");
    return;
  }
  const planning = command === "proposal" || (command === "upgrade" && a[0] === "--plan");
  const dirFlag = "--open-artifact-dir";
  const dirFlags = a.filter((value) => value === dirFlag || value.startsWith(dirFlag + "="));
  let openArtifactDir: string | undefined;
  if (dirFlags.length) {
    if (!planning || dirFlags.length > 1) throw new Error("Specify --open-artifact-dir once when creating the proposal");
    const flag = dirFlags[0];
    openArtifactDir = flag === dirFlag ? arg(a, dirFlag) : flag.slice(dirFlag.length + 1);
    if (!openArtifactDir || openArtifactDir.startsWith("--")) throw new Error("--open-artifact-dir requires a project-relative directory");
  }
  if (command === "inspect") {
    const v = inspectTarget(a[0]);
    if (a.includes("--format=env"))
      process.stdout.write(
        Object.entries({
          TARGET_ROOT: v.targetRoot,
          TOPOLOGY: v.topology,
          HAS_GIT: Number(v.hasGit),
          CHILD_REPOS: v.childRepositories.join(",") || "none",
          SKIPPED_DIRECTORIES: v.skippedDirectories.join(",") || "none",
          BACKEND_SIGNAL: Number(v.signals.backend),
          FRONTEND_SIGNAL: Number(v.signals.frontend),
          NODE_PROJECT_SIGNAL: Number(v.signals.nodeProject),
          LIBRARY_OR_CLI_SIGNAL: Number(v.signals.libraryOrCli),
          DB_SIGNAL: Number(v.signals.database),
          AI_WORKFLOW_SURFACES: v.aiWorkflowSurfaces.join(" "),
        })
          .map(([k, v]) => k + "=" + v)
          .join("\n") + "\n",
      );
    else process.stdout.write(json(v));
    return;
  }
  if (planning) {
    const p = createProposal(command === "proposal" ? a[0] : a[1], {
      openArtifactDir,
      locale: arg(a, "--locale") as Locale | undefined,
      adapters: arg(a, "--adapters"),
      modules: arg(a, "--modules"),
      mode: command === "upgrade" ? "upgrade" : "adopt",
      overrides: arg(a, "--overrides")
        ? readJson(arg(a, "--overrides")!)
        : undefined,
      sourceSelfUse: a.includes("--source-self-use"),
      bundleReader: a.includes("--bundle-reader"),
      reviewedRetirements: arg(a, "--reviewed-retirements")
        ? JSON.parse(readFileSync(arg(a, "--reviewed-retirements")!, "utf8"))
        : undefined,
      reviewedLegacyFiles: arg(a, "--reviewed-legacy-files")
        ? JSON.parse(readFileSync(arg(a, "--reviewed-legacy-files")!, "utf8"))
        : undefined,
    });
    const output = arg(a, "--output");
    if (output) {
      mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
      atomic(path.resolve(output), Buffer.from(json(p)), 0o600);
    }
    process.stdout.write(
      json({ ...p, operations: p.operations.map(({ content, ...op }) => op) }),
    );
    return;
  }
  if (command === "prune-migrations") {
    const keepRaw = arg(a, "--keep");
    process.stdout.write(json(pruneMigrations(a[0], { keep: keepRaw !== undefined ? Number(keepRaw) : 3, dryRun: a.includes("--dry-run") })));
    return;
  }
  const proposal = arg(a, "--proposal");
  if (proposal) {
    if (
      command === "adopt" ||
      (command === "upgrade" && a[0] === "--apply") ||
      command === "resume"
    )
      process.stdout.write(json(applyProposal(proposal)));
    else if (command === "rollback")
      process.stdout.write(json(rollbackProposal(proposal)));
    else if (command === "finalize")
      process.stdout.write(
        json(finalizeProposal(proposal, arg(a, "--host-evidence"))),
      );
    else throw new Error("Unknown command");
    return;
  }
  throw new Error(managerUsage);
}
export async function runManagerCli(): Promise<void> {
  await main().catch((e) => {
    const args = process.argv.slice(2);
    let locale = arg(args, "--locale") ?? "en";
    try { const proposalFile = arg(args, "--proposal"); if (proposalFile) locale = readJson(proposalFile).locale ?? locale; } catch {}
    const detail = e instanceof Error ? e.message : String(e);
    const guidance = locale === "zh-CN" ? "维护操作未完成。请保留提案与恢复日志，核对以下原因；不要强制覆盖已变化的文件：" : "Maintenance did not complete. Keep the proposal and recovery journal; review this cause before retrying:";
    process.stderr.write(guidance + "\n" + detail + "\n");
    process.exitCode = 2;
  });
}
