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
import { resolveDesignConfig } from "../harness/core/project-config.ts";
import { AI_WORKFLOW_SURFACES, isHarnessProduct, ROOT_ADAPTER_ENTRIES } from "../harness/core/products.ts";
import { withWikiLock } from "../harness/wiki/files.ts";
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
  /** True when host adapter verification is required before finalizing (adopt, adapter change, or modified adapter entry). */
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
const READER_LICENSE_SEPARATOR = "\n\n--------------------\n\n";
const RETAINED_READER_ASSET = /^\.lumine\/wiki-reader\/chunks\/[^/]+\.js(?:\.LEGAL\.txt)?$/;
const RETIRED_DOCUMENT_SEEDS = ["docs/index.md", "docs/workflow-artifacts.md", "docs/FRONTEND.md"];
function mergeReaderLicenses(current: string, previous: string): string {
  return [...new Set([current, previous].flatMap((text) => text.split(READER_LICENSE_SEPARATOR)).filter((block) => block.trim()))]
    .join(READER_LICENSE_SEPARATOR);
}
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
    if (existsSync(p) && lstatSync(p).isSymbolicLink())
      throw new Error("Symlink target rejected: " + rel);
    p = path.dirname(p);
  }
  return f;
}
function atomic(f: string, content: Uint8Array, mode = 0o644) {
  mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + ".lumine-" + randomUUID() + ".tmp";
  writeFileSync(tmp, content, { mode });
  renameSync(tmp, f);
  chmodSync(f, mode);
}
function git(root: string, args: string[]): string {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}
interface DetectedDevService {
  name: string;
  path: string;
  kind: "frontend" | "backend" | "worker" | "fullstack" | "container-stack";
  commandHint: string;
}

function detectPackageManager(root: string): "pnpm" | "yarn" | "bun" | "npm" {
  try {
    const pkgPath = path.join(root, "package.json");
    if (existsSync(pkgPath)) {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { packageManager?: unknown };
      if (typeof pkg.packageManager === "string") {
        if (pkg.packageManager.startsWith("pnpm")) return "pnpm";
        if (pkg.packageManager.startsWith("yarn")) return "yarn";
        if (pkg.packageManager.startsWith("bun")) return "bun";
      }
    }
  } catch { /* ignore */ }
  if (existsSync(path.join(root, "pnpm-lock.yaml")) || existsSync(path.join(root, "pnpm-workspace.yaml"))) return "pnpm";
  if (existsSync(path.join(root, "yarn.lock"))) return "yarn";
  if (existsSync(path.join(root, "bun.lock")) || existsSync(path.join(root, "bun.lockb"))) return "bun";
  return "npm";
}

function collectWorkspaceDirs(root: string): string[] {
  const dirs = new Set<string>();
  const addChildDirs = (parentRel: string) => {
    const abs = path.join(root, parentRel);
    if (!existsSync(abs) || !statSync(abs).isDirectory()) return;
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
      dirs.add(slash(path.join(parentRel, entry.name)));
    }
  };
  for (const container of ["apps", "packages", "services"]) addChildDirs(container);
  for (const single of ["web", "frontend", "client", "admin", "server", "backend", "api", "worker"]) {
    const abs = path.join(root, single);
    if (existsSync(abs) && statSync(abs).isDirectory() && (existsSync(path.join(abs, "package.json")) || existsSync(path.join(abs, "go.mod")) || existsSync(path.join(abs, "pyproject.toml")) || existsSync(path.join(abs, "pom.xml")))) {
      dirs.add(single);
    }
  }
  return [...dirs].sort();
}

function classifyNodePackage(dirAbs: string): { isFrontend: boolean; isBackend: boolean; isWorker: boolean; devScript?: string } {
  const pkgFile = path.join(dirAbs, "package.json");
  let deps: Record<string, string> = {};
  let scripts: Record<string, string> = {};
  if (existsSync(pkgFile)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgFile, "utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; scripts?: Record<string, string> };
      deps = { ...pkg.dependencies, ...pkg.devDependencies };
      scripts = pkg.scripts ?? {};
    } catch { /* ignore */ }
  }
  const hasAnyDep = (names: string[]) => names.some((n) => n in deps);
  const isFrontend = hasAnyDep(["vite", "react", "vue", "nuxt", "next", "svelte", "@sveltejs/kit", "@angular/core"])
    || ["vite.config.ts", "vite.config.mts", "vite.config.js", "nuxt.config.ts", "next.config.ts", "next.config.mjs", "src/views"].some((f) => existsSync(path.join(dirAbs, f)));
  const isBackend = hasAnyDep(["@nestjs/core", "express", "fastify", "koa", "hono", "@hono/node-server", "elysia"])
    || ["nest-cli.json", "go.mod", "pom.xml", "pyproject.toml"].some((f) => existsSync(path.join(dirAbs, f)));
  const baseName = path.basename(dirAbs).toLowerCase();
  const isWorker = !isFrontend && (baseName.includes("worker") || baseName.includes("queue") || (hasAnyDep(["bullmq", "agenda", "bee-queue"]) && !isBackend));
  const devScript = scripts.dev ? "dev" : scripts["start:dev"] ? "start:dev" : undefined;
  return { isFrontend, isBackend, isWorker, devScript };
}

export function inspectTarget(input: string) {
  const root = realpathSync(path.resolve(input));
  const childRepositories = readdirSync(root, { withFileTypes: true })
    .filter(
      (e) =>
        e.isDirectory() &&
        !e.name.startsWith(".") &&
        existsSync(path.join(root, e.name, ".git")),
    )
    .map((e) => e.name)
    .sort();
  const workspaceDirs = collectWorkspaceDirs(root);
  const isMonorepo = existsSync(path.join(root, "pnpm-workspace.yaml"))
    || existsSync(path.join(root, "turbo.json"))
    || workspaceDirs.some((d) => d.startsWith("apps/") || d.startsWith("packages/"));
  const roots = [root, ...childRepositories.map((r) => path.join(root, r))];
  const scanDirs = [...new Set([...roots, ...workspaceDirs.map((rel) => path.join(root, rel))])];
  let backend = false;
  let frontend = false;
  const candidateDevServices: DetectedDevService[] = [];
  const pm = detectPackageManager(root);

  for (const dirAbs of scanDirs) {
    const rel = slash(path.relative(root, dirAbs)) || ".";
    const info = classifyNodePackage(dirAbs);
    if (info.isBackend || info.isWorker) backend = true;
    if (info.isFrontend) frontend = true;
    if (rel !== "." && (info.devScript || existsSync(path.join(dirAbs, "go.mod")))) {
      const kind: DetectedDevService["kind"] = info.isFrontend && info.isBackend
        ? "fullstack"
        : info.isFrontend
          ? "frontend"
          : info.isWorker
            ? "worker"
            : "backend";
      const commandHint = existsSync(path.join(dirAbs, "go.mod"))
        ? "go run ."
        : `${pm} run ${info.devScript}`;
      candidateDevServices.push({ name: path.basename(rel), path: rel, kind, commandHint });
    }
  }
  const rootInfo = classifyNodePackage(root);
  if (!candidateDevServices.length && rootInfo.devScript) {
    candidateDevServices.push({
      name: path.basename(root),
      path: ".",
      kind: rootInfo.isFrontend && rootInfo.isBackend ? "fullstack" : rootInfo.isFrontend ? "frontend" : "backend",
      commandHint: `${pm} run ${rootInfo.devScript}`
    });
  }
  const composeFile = ["docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"].find((f) => existsSync(path.join(root, f)));
  if (composeFile) {
    candidateDevServices.push({ name: "docker-compose", path: composeFile, kind: "container-stack", commandHint: "docker compose up -d" });
  }

  const candidateVerifyCommands: string[] = [];
  const rootPkgFile = path.join(root, "package.json");
  if (existsSync(rootPkgFile)) {
    try {
      const pkg = JSON.parse(readFileSync(rootPkgFile, "utf8")) as { scripts?: Record<string, string> };
      const scripts = pkg.scripts ?? {};
      const runPrefix = pm === "npm" ? "npm run" : pm;
      for (const scriptName of ["typecheck", "lint", "test"]) {
        if (typeof scripts[scriptName] === "string" && !/no test specified/i.test(scripts[scriptName])) {
          candidateVerifyCommands.push(`${runPrefix} ${scriptName}`);
        }
      }
    } catch { /* ignore */ }
  }
  if (existsSync(path.join(root, "go.mod"))) candidateVerifyCommands.push("go test ./...");

  const ignorePath = path.join(root, ".gitignore");
  const ignoreLines = existsSync(ignorePath) ? readFileSync(ignorePath, "utf8").split(/\r?\n/).map((line) => line.trim()) : [];
  const missingGitignorePatterns = [".lumine/local/", ".lumine-migrations/", "**/.artifact.json", "**/_agent/"].filter((p) => !ignoreLines.includes(p));

  const nodeProject = existsSync(rootPkgFile);
  return {
    schemaVersion: 2,
    targetRoot: root,
    childRepositories,
    workspacePackages: workspaceDirs,
    hasGit: git(root, ["rev-parse", "--show-toplevel"]) === root,
    gitStatus: git(root, ["status", "--porcelain=v1", "-uall"]),
    topology: childRepositories.length
      ? "workspace-with-child-repos"
      : isMonorepo && backend && frontend
        ? "monorepo-fullstack"
        : backend && frontend
          ? "single-fullstack"
          : backend
            ? "backend-only"
            : frontend
              ? "frontend-only"
              : nodeProject
                ? "library-or-cli"
                : "unknown-traditional",
    signals: {
      backend,
      frontend,
      monorepo: isMonorepo,
      dockerCompose: Boolean(composeFile),
      nodeProject,
      database: backend || Boolean(composeFile),
      libraryOrCli: nodeProject && !frontend && !backend,
    },
    candidateVerifyCommands,
    candidateDevServices,
    missingGitignorePatterns,
    aiWorkflowSurfaces: AI_WORKFLOW_SURFACES.filter((f) => existsSync(path.join(root, f))),
  };
}
function localized(relative: string, locale: Locale): string {
  const local = path.join(SKILL_ROOT, "assets/locales", locale, relative);
  if (locale === "en" && existsSync(local)) return local;
  return path.join(SKILL_ROOT, "assets", relative);
}
function sourceMap(locale: Locale, adapters: string[], bundleReader = false): Map<string, string> {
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
  if (bundleReader) {
    add(path.join(SKILL_ROOT, "assets/wiki-reader"), ".lumine/wiki-reader");
  }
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
function renderRootTemplate(
  content: string,
  root: string,
  project: Config,
  locale: Locale,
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
  const standardsEntry = slash(path.join(project.wiki.root, "engineering/README.md"));
  const standardsFile = target(root, standardsEntry);
  const hasStandards = existsSync(standardsFile) && lstatSync(standardsFile).isFile() && readFileSync(standardsFile, "utf8").trim();
  const values: Record<string, string> = {
    project_name: path.basename(root),
    wiki_entry: wikiEntry,
    wiki_docs_entry: slash(path.relative("docs", wikiEntry)),
    standards_entry: hasStandards
      ? `[${zh ? "工程规范与按任务必读" : "Engineering standards and required reading"}](<${standardsEntry}>)`
      : zh
        ? "本项目尚未声明规范附件；已有仓库／子仓规则按其适用范围执行。"
        : "No standards attachment is declared here yet; existing repository and child-repository rules retain their scope.",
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
export function createProposal(
  input: string,
  options: ProposalOptions = {},
): Proposal {
  const inspect = inspectTarget(input),
    root = inspect.targetRoot;
  const legacy = inspectLegacy(root);
  const configFile = path.join(root, ".lumine/project.json");
  const current = existsSync(configFile)
    ? readJson(configFile)
    : legacy.project;
  if (existsSync(configFile) && legacy.exists) {
    const marker = path.join(root, ".lumine/root.json");
    const m = existsSync(marker) ? readJson(marker) : {};
    if (!m.migrationId || typeof m.migrationId !== "string") throw new Error("Conflicting active roots; recover the incomplete migration first.");
    const previousProposal = target(root, `.lumine-migrations/${m.migrationId}/proposal.json`);
    if (!existsSync(previousProposal)) throw new Error("Conflicting active roots: migration identity has no recovery proposal.");
    const previous = readJson(previousProposal) as Proposal;
    if (previous.targetRoot !== root || previous.proposalId !== m.migrationId || sign(previous) !== previous.integrity) throw new Error("Conflicting active roots: migration identity mismatch.");
  }
  const locale = options.locale ?? current.locale ?? "en";
  if (!["zh-CN", "en"].includes(locale))
    throw new Error("locale must be zh-CN or en");
  const adapters =
    options.adapters === undefined
      ? (current.selectedAdapters ?? [])
      : options.adapters === "none"
        ? []
        : [...new Set(options.adapters.split(",").filter(Boolean))];
  if (adapters.some((x: string) => !isHarnessProduct(x)))
    throw new Error("Unknown adapter");
  const proposalId = randomUUID();
  const project: Config = convertLegacyProject(
    current,
    inspect.childRepositories,
  );
  Object.assign(project, {
    schemaVersion: current.schemaVersion === 4 || current.schemaVersion === 3 ? current.schemaVersion : 2,
    workflowVersion: 3,
    locale,
    topology: inspect.topology,
    selectedAdapters: adapters,
  });
  if (options.modules)
    project.modules = options.modules
      .split(",")
      .filter((x) => x !== "generated");
  project.wiki ??= {
    root: "docs/repowiki",
    watchScopes: project.repositories.map((r: any) => ({
      repoId: r.id,
      path: ".",
    })),
    maxCards: 6,
    maxContextChars: 12000,
  };
  const overrides = options.overrides ?? {};
  if (overrides[".lumine/project.json"]) {
    const custom = JSON.parse(
      Buffer.from(overrides[".lumine/project.json"], "base64").toString(),
    );
    if (custom.locale !== locale || custom.schemaVersion !== project.schemaVersion)
      throw new Error("Config override must match proposal language and version");
    Object.assign(project, custom);
    project.selectedAdapters = adapters;
  }
  project.design = resolveDesignConfig(root, project.design, options.openArtifactDir);
  const previousFile = path.join(root, ".lumine/managed.json");
  const previous = existsSync(previousFile)
    ? (readJson(previousFile).files ?? {})
    : legacy.managed;
  const operations: Operation[] = [];
  const retirementWarnings: string[] = [];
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
      if (previous[rel]?.hash === before) action = "write";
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
  // Write new chunks and styles before switching reader.js so readers never observe half-installed assets.
  const readerEntry = ".lumine/wiki-reader/reader.js";
  const distributionFiles = [...sourceMap(locale, adapters, Boolean(options.bundleReader))].sort((a, b) =>
    Number(a[0] === readerEntry) - Number(b[0] === readerEntry),
  );
  const wikiRoot = path.resolve(root, project.wiki.root);
  for (const [rel, f] of distributionFiles) {
    if (options.sourceSelfUse && (rel.startsWith(".agents/skills/") || rel.startsWith(".lumine/"))) continue;
    // A custom Wiki can own docs/README.md itself. Never seed over Wiki content.
    if (rel.startsWith("docs/") && path.resolve(root, rel).startsWith(wikiRoot + path.sep)) continue;
    if (!existsSync(f)) throw new Error("Missing distribution asset: " + rel);
    let body = readFileSync(f);
    if (rel === "AGENTS.md" || rel === "ARCHITECTURE.md" || rel === "docs/README.md") {
      body = Buffer.from(
        renderRootTemplate(body.toString(), root, project, locale),
      );
    }
    add(rel, body, f, rel.endsWith("/cli") ? 0o755 : 0o644);
  }
  if (options.sourceSelfUse) add(".lumine/cli", Buffer.from('#!/usr/bin/env bash\nset -euo pipefail\nLUMINE_SOURCE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"\nexec "$LUMINE_SOURCE_ROOT/skills/lumine-harness/assets/harness/cli" "$@"\n'), undefined, 0o755, true);
  for (const [rel, content] of Object.entries(overrides)) {
    if (
      [
        ".lumine/project.json",
        ".lumine/root.json",
        ".lumine/managed.json",
      ].includes(rel)
    )
      continue;
    const i = operations.findIndex((o) => o.path === rel);
    const body = Buffer.from(content, "base64");
    const source = i >= 0 && operations[i].after === hash(body) ? operations[i].source : undefined;
    if (i >= 0) operations.splice(i, 1);
    add(rel, body, source, 0o644, true);
  }
  const ignoreFile = path.join(root, ".gitignore"),
    ignore = existsSync(ignoreFile) ? readFileSync(ignoreFile, "utf8") : "";
  const patterns = [".lumine/local/", ".lumine-migrations/"];
  const updated =
    ignore +
    (ignore && !ignore.endsWith("\n") ? "\n" : "") +
    patterns
      .filter((p) => !ignore.split("\n").includes(p))
      .map((p) => p + "\n")
      .join("");
  add(".gitignore", Buffer.from(updated), undefined, 0o644, true);
  add(
    ".lumine/project.json",
    Buffer.from(json(project)),
    undefined,
    0o644,
    true,
  );
  const oldMarker = existsSync(path.join(root, ".lumine/root.json"))
    ? readJson(path.join(root, ".lumine/root.json"))
    : {};
  const marker = {
    ...oldMarker,
    schemaVersion: 2,
    kind: "lumine-root",
    projectId: oldMarker.projectId ?? randomUUID(),
    distributionVersion: "3.10.0",
    instructions: "AGENTS.md",
    skills: options.sourceSelfUse
      ? "skills/lumine-harness/assets/skills"
      : ".agents/skills",
    ...(options.sourceSelfUse ? { runtime: "skills/lumine-harness/assets/harness" } : {}),
    migrationId: proposalId,
    migrationStatus: "applied",
  };
  add(".lumine/root.json", Buffer.from(json(marker)), undefined, 0o644, true);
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
      retirementWarnings.push(locale === "zh-CN"
        ? `保留 ${rel}：无法安全核对文件类型或路径；请检查原件并完成资料归位，不自动退休。`
        : `Preserve ${rel}: its path or file type cannot be assessed safely. Inspect and reconcile the original; it will not be retired automatically.`);
      continue;
    }
    if (!before) continue;
    const reviewed = reviewedRetirements.has(rel);
    operations.push({ path: rel, action: reviewed ? "delete" : "preserve", before, after: reviewed ? null : before });
    if (!reviewed) retirementWarnings.push(locale === "zh-CN"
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
    const ownedAndUnchanged = meta?.source === "lumine-harness" && meta.hash === before;
    operations.push({ path: rel, action: ownedAndUnchanged ? "delete" : "conflict", before, after: null });
    if (!ownedAndUnchanged) retirementWarnings.push(locale === "zh-CN"
      ? `取消选择 ${adapter} 时保留 ${rel}：文件已修改或缺少安装器所有权记录。请通过已审阅的提案覆盖指定最终内容，仅移除 Lumine 入口并保留其他设置。`
      : `Deselecting ${adapter} preserves ${rel}: the file was modified or has no installer ownership record. Supply a reviewed proposal override containing the final configuration, removing only the Lumine entry and preserving other settings.`);
  }
  for (const [rel, meta] of Object.entries(previous) as [string, any][]) {
    if (
      operations.some((o) => o.path === rel) ||
      !rel.startsWith(".lumine/") ||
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
    if (before && meta.hash === before)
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
      retirementWarnings.push(`${issue.code}: ${issue.path}: ${issue.message}`);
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
  const mode = options.mode ?? (legacy.exists ? "migrate" : "adopt");
  const previousAdapters = Array.isArray(current.selectedAdapters) ? [...current.selectedAdapters].sort() : [];
  const nextAdapters = [...project.selectedAdapters].sort();
  const sameAdapters = previousAdapters.length === nextAdapters.length && previousAdapters.every((item, idx) => item === nextAdapters[idx]);
  const adapterEntryTargets = new Set(Object.values(ROOT_ADAPTER_ENTRIES).filter((entry): entry is NonNullable<typeof entry> => Boolean(entry)).map((entry) => entry.target));
  adapterEntryTargets.add(".lumine/adapters/deepseek-harness/hooks.json");
  const adapterEntriesUnchanged = operations.every((op) => !adapterEntryTargets.has(op.path) || (op.action === "write" && op.before === op.after));
  const routineUpgradeWithoutAdapterChange = mode === "upgrade" && !legacy.exists && !Object.keys(transition.bridges).length && sameAdapters && adapterEntriesUnchanged;
  const requiresHostVerification = project.selectedAdapters.length > 0 && !routineUpgradeWithoutAdapterChange;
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
    knowledgeMode,
    integrity: "",
    warnings: [
      ...(legacy.exists
        ? [
            locale === "zh-CN" ? "历史文档保留，项目专有约束通过已审阅内容转换。迁移完成前需要刷新宿主并核实新入口的实际调用。" : "Historical documents are preserved; project-specific workflow and Skill constraints require reviewed conversion. Host configuration must be refreshed before finalization.",
          ]
        : []),
      ...retirementWarnings,
    ],
  };
  p.integrity = sign(p);
  return p;
}
function recoveryDir(p: Proposal) {
  return target(p.targetRoot, ".lumine-migrations/" + p.proposalId);
}
function verify(p: Proposal, checkSources = true) {
  if (p.schemaVersion !== 2 || sign(p) !== p.integrity)
    throw new Error("Proposal integrity mismatch");
  if (p.knowledgeMode !== undefined && !["preserve", "convert"].includes(p.knowledgeMode)) throw new Error("Unknown proposal knowledge mode");
  if (p.knowledgeMode === "preserve" && p.operations.some((op) => op.action !== "preserve" && (op.path.startsWith(".lumine/wiki-state/") || op.path === ".lumine/wiki.lock.json" || op.path.startsWith(`${p.project.wiki.root}/`)))) throw new Error("KNOWLEDGE_PRESERVE_CONFLICT: a runtime-only upgrade cannot rewrite Wiki content or state");
  if (realpathSync(p.targetRoot) !== p.targetRoot)
    throw new Error("Project identity changed");
  for (const op of p.operations) {
    target(p.targetRoot, op.path);
    if (op.content && hash(Buffer.from(op.content, "base64")) !== op.after)
      throw new Error("Invalid operation content");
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
  if (p.project.design !== undefined) resolveDesignConfig(p.targetRoot, p.project.design);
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
  // Remove empty retired .lumine/wiki-reader subdirectories after externalizing reader assets.
  try {
    const readerTarget = target(p.targetRoot, ".lumine/wiki-reader");
    if (existsSync(readerTarget) && files(readerTarget).length === 0) {
      rmSync(readerTarget, { recursive: true, force: true });
    }
  } catch { /* non-fatal */ }
  // Record the shared Skill/Plugin wiki-reader path in local machine config so target repos stay lean without copying ~15 MB assets.
  try {
    const readerDir = path.join(SKILL_ROOT, "assets/wiki-reader");
    if (existsSync(path.join(readerDir, "index.html"))) {
      atomic(
        target(p.targetRoot, ".lumine/local/reader-source.json"),
        Buffer.from(json({ readerDir, updatedAt: new Date().toISOString() })),
        0o600,
      );
    }
  } catch { /* non-fatal */ }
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
  if ((currentSchema === 3 || currentSchema === 4) && (originalSchema ?? 0) < currentSchema) {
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
        !body.toString().split("\n").includes(".lumine-migrations/")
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
  verifyKnowledgeInputs(p, true);
  const dir = recoveryDir(p),
    jf = path.join(dir, "journal.json"),
    j = readJson(jf) as Journal;
  if (!["applied", "awaiting_host_verification", "finalizing", "complete"].includes(j.status))
    throw new Error("Migration application is incomplete; resume the proposal before finalization.");
  if (j.status === "complete")
    return { status: "complete", proposalId: p.proposalId };
  const needsHostVerification = p.requiresHostVerification ?? p.project.selectedAdapters.length > 0;
  if (needsHostVerification || (p.project.selectedAdapters.length > 0 && evidenceFile)) {
    if (!evidenceFile)
      throw new Error("Real host evidence is required for selected adapters");
    const evidence = readJson(evidenceFile);
    for (const adapter of p.project.selectedAdapters) {
      const e = evidence[adapter];
      if (!e?.sessionId || !e?.observedAt || !e?.artifact)
        throw new Error("Missing host evidence: " + adapter);
      const observedAt = Date.parse(e.observedAt);
      const appliedAt = Date.parse(j.appliedAt ?? "");
      if (!Number.isFinite(observedAt) || !Number.isFinite(appliedAt) ||
          observedAt < appliedAt || observedAt > Date.now() + 60000)
        throw new Error("Host evidence must be observed after this proposal was applied");
      const artifact = target(p.targetRoot, e.artifact);
      if (!existsSync(artifact)) throw new Error("Host evidence file missing");
      const payload = readJson(artifact);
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
        ![".lumine/project.json", ".lumine/root.json", ".lumine/managed.json", ".lumine/cli"].includes(op.path) &&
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
