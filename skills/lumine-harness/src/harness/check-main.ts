import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { canonicalSkillsRoot, projectRuntimeRoot, readRootManifest, requireHarnessRoot } from "./core/root-resolver.ts";
import { loadProjectConfig, resolveProjectPath } from "./core/project-config.ts";
import type { ContractIssue } from "./core/documents.ts";
import { inspectSharedSkillCatalog } from "./core/skill-catalog.ts";
import { checkProjectContracts } from "./core/project-checks.ts";
import { commandLocale, formatCommandError, formatHumanIssue } from "./core/messages.ts";
import { checkPlanPackages } from "./core/plans-manager.ts";
import { checkInstructionEntrypoints } from "./core/instruction-entrypoints.ts";

const REQUIRED_SKILLS = ["lumine-plan", "lumine-run", "lumine-knowledge", "lumine-design"];
const CAPABILITIES = ["project_instructions", "session_context", "skill_discovery", "skill_read", "pre_mutation_gate", "stop_gate", "automatic_continuation", "session_isolation"];
const RESULTS = new Set(["passed", "needs_setup", "not_tested", "not_observable", "not_applicable", "failed"]);
const EVIDENCE_LEVELS = new Set(["official_declared", "repository_checked", "runtime_observed", "behavior_verified"]);
export interface TasteCoverage {
  candidates: number;
  scanned: number;
  unscanned: string[];
  failed: string[];
}
export interface CheckResult { ok: boolean; scope: string; issues: ContractIssue[]; evidenceLevel: "repository_checked"; coverage?: TasteCoverage }
export const isTasteCandidate = (file: string): boolean => /\.(?:vue|html|tsx|jsx)$/i.test(file);

export function tasteSummary(coverage: TasteCoverage, zh: boolean): string {
  const { candidates, scanned, unscanned, failed } = coverage;
  return zh
    ? `UI 源码提示（Vue、HTML、TSX、JSX），候选 ${candidates}，已扫描 ${scanned}，超出上限 ${unscanned.length}，读取失败 ${failed.length}。实际界面需另行复核。`
    : `UI source hints (Vue, HTML, TSX, JSX): ${candidates} candidates, ${scanned} scanned, ${unscanned.length} over limit, ${failed.length} read errors. Review rendered UI separately.`;
}

/** Explicit directories have no file cap. Automatic verification shares a single cap across repositories. */
export function scanTaste(root: string, targets: string[], limit = Infinity): CheckResult & { coverage: TasteCoverage } {
  const coverage: TasteCoverage = { candidates: 0, scanned: 0, unscanned: [], failed: [] };
  const issues: ContractIssue[] = [];
  const walk = (relative: string) => {
    try {
      const file = resolveProjectPath(root, relative, "taste target");
      const stat = lstatSync(file);
      if (stat.isDirectory()) {
        for (const item of readdirSync(file, { withFileTypes: true })) {
          if (![".git", "node_modules", "dist", ".lumine"].includes(item.name) && !item.isSymbolicLink()) walk(path.posix.join(relative, item.name));
        }
        return;
      }
      if (!stat.isFile()) throw new Error("Expected a regular file or directory");
      if (!isTasteCandidate(file)) return;
      if (++coverage.candidates > limit) {
        coverage.unscanned.push(relative);
        return;
      }
      const source = readFileSync(file, "utf8");
      coverage.scanned++;
      let line = 1, cursor = 0;
      for (const segment of source.matchAll(/>([^<>]*)</g)) {
        for (const hit of segment[1].matchAll(/TODO|FIXME|placeholder|待开发|测试文案/gi)) {
          const position = segment.index + 1 + hit.index;
          line += source.slice(cursor, position).split("\n").length - 1;
          cursor = position;
          issues.push({
            code: "VISIBLE_PLACEHOLDER", severity: "warning", path: relative, line,
            message: `${relative}:${line} — possible temporary UI copy (${hit[0]})`,
            remediation: "Check whether this text is visible in the rendered UI."
          });
        }
      }
    } catch (error) {
      coverage.failed.push(relative);
      const code = (error as NodeJS.ErrnoException).code ?? "invalid path or file type";
      issues.push({ code: "TASTE_READ_ERROR", path: relative, message: `Cannot scan ${relative} (${code})`, remediation: "Check the path, type and read permissions." });
    }
  };
  for (const target of targets) walk(target);
  return { ok: coverage.failed.length === 0, scope: "taste", issues, coverage, evidenceLevel: "repository_checked" };
}
/** Read-only structural checks. A passing check never grants implementation permission or proves host behavior. */
export function runChecks(root: string, command = "health", target?: string): CheckResult {
  const issues: ContractIssue[] = [];
  const rel = (...parts: string[]) => resolveProjectPath(root, parts.join("/"));
  const has = (file: string) => existsSync(rel(file));
  const read = (file: string) => readFileSync(rel(file), "utf8");
  const fail = (message: string, remediation: string, code = "CHECK_FAILED", file?: string) => issues.push({ code, message, remediation, path: file });
  const required = (file: string) => { if (!has(file) || !read(file).trim()) fail(`Required file missing or empty: ${file}`, "Restore the configured project asset.", "MISSING_ASSET", file); };
  const config = loadProjectConfig(root);
  const manifest = readRootManifest(root);
  const runtime = projectRuntimeRoot(root);
  const checkArchitecture = () => { if (has("ARCHITECTURE.md")) required("ARCHITECTURE.md"); };
  const checkHealth = () => {
    required(".lumine/project.json");
    required(manifest.instructions);
    issues.push(...checkInstructionEntrypoints(root, manifest.instructions));
    const raw = JSON.parse(read(".lumine/project.json"));
    if (raw.schemaVersion !== config.schemaVersion || raw.workflowVersion !== config.workflowVersion) fail("Project configuration must declare its supported schemaVersion and workflowVersion", "Complete the reviewed project migration.", "CONFIG_VERSION");
    const inspection = inspectSharedSkillCatalog(root);
    const catalog = inspection.skills;
    for (const issue of inspection.diagnostics) fail(issue.message, "Fix this canonical project Skill metadata.", "INVALID_SKILL", issue.file);
    for (const name of REQUIRED_SKILLS) if (!catalog.some((skill) => skill.name === name)) fail(`Missing shared Skill: ${name}`, `Restore ${path.relative(root, canonicalSkillsRoot(root))}/${name}/SKILL.md.`, "MISSING_SKILL");
    for (const file of ["cli", "check.mjs", "core/workflow-cli.mjs", "core/session-context.mjs"]) {
      const absolute = path.join(runtime, file);
      if (!existsSync(absolute)) fail(`Missing runtime asset: ${path.relative(root, absolute)}`, "Reinstall or rebuild the runtime from its TypeScript source.", "MISSING_RUNTIME");
    }
    issues.push(...checkPlanPackages(root).issues);
    issues.push(...checkProjectContracts(root));
  };
  const checkAdapters = () => {
    const file = path.join(runtime, "adapter-capabilities.json");
    const value = JSON.parse(readFileSync(file, "utf8"));
    if (value.schemaVersion !== 4) fail("Invalid adapter capability schema", "Restore schemaVersion 4 capability metadata.", "ADAPTER_SCHEMA");
    for (const [product, raw] of Object.entries(value.products ?? {})) {
      const item = raw as Record<string, any>;
      for (const field of ["implementation", "setup", "setupActions", "limitations", "skills", "continuation", "capabilities", "maturity", "failMode"]) {
        if (!(field in item)) fail(`${product} capability manifest missing ${field}`, "Restore the complete capability contract.", "ADAPTER_CONTRACT");
      }
      for (const name of CAPABILITIES) {
        const evidence = item.capabilities?.[name];
        if (!evidence || !RESULTS.has(evidence.result) || !EVIDENCE_LEVELS.has(evidence.evidenceLevel)) fail(`${product}: invalid ${name} evidence`, "Keep repository checks separate from actual host observations.", "ADAPTER_EVIDENCE");
      }
    }
    for (const product of config.selectedAdapters) if (!value.products?.[product]) fail(`No capability declaration for ${product}`, "Restore the selected Adapter manifest.", "MISSING_ADAPTER");
  };
  const checkDesign = (designTarget: string): void => {
    let file = designTarget;
    if (path.posix.basename(designTarget) === "canvas.json" && path.posix.basename(path.posix.dirname(designTarget)) === "project") {
      file = path.posix.dirname(path.posix.dirname(designTarget));
    }
    const absolute = rel(file);
    if (existsSync(absolute) && statSync(absolute).isDirectory()) {
      const hasReadableFiles = (dir: string): boolean => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          if (entry.isSymbolicLink() || entry.name.startsWith(".") || ["node_modules", "_agent", "_blobs"].includes(entry.name)) continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (hasReadableFiles(full)) return true;
          } else if (entry.isFile() && statSync(full).size > 0) {
            return true;
          }
        }
        return false;
      };
      const optionalCanvas = path.join(absolute, "project", "canvas.json");
      if (existsSync(optionalCanvas)) {
        try {
          JSON.parse(readFileSync(optionalCanvas, "utf8"));
        } catch {
          fail("Invalid JSON in project/canvas.json", "Verify the JSON syntax or re-save the artifact from Open Artifacts.", "DESIGN_CANVAS", designTarget);
          return;
        }
        if (!hasReadableFiles(absolute)) {
          fail("Design directory contains no readable non-empty files", "Ensure the design files are committed in the handoff directory.", "DESIGN_REFERENCE", designTarget);
        }
        return;
      }
      if (existsSync(path.join(absolute, "DESIGN.md"))) {
        file = path.posix.join(file, "DESIGN.md");
      } else {
        if (!hasReadableFiles(absolute)) {
          fail(`Design directory is empty: ${designTarget}`, "Include offline HTML prototypes, Open Artifacts files, or DESIGN.md in this directory.", "MISSING_ASSET", designTarget);
        }
        return;
      }
    } else if (!path.posix.extname(designTarget)) {
      file = `docs/plans/${designTarget}/design`;
    }
    if (!/\.(?:md|html?)$/i.test(file)) {
      if (!existsSync(absolute) || !statSync(absolute).isFile() || statSync(absolute).size === 0) {
        fail(`Design file missing or empty: ${designTarget}`, "Provide the project-relative path to the design source or attachment.", "MISSING_ASSET", designTarget);
      }
      return;
    }
    required(file);
    if (!has(file)) return;
    for (const match of read(file).matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
      const link = match[1].trim().replace(/^<|>$/g, "").split(/\s+["']/)[0];
      if (!link || /^(?:https?:|mailto:|#)/i.test(link)) continue;
      const relative = path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURIComponent(link.split("#")[0])));
      if (!has(relative)) fail(`Design reference is missing: ${link}`, "Restore or update this declared reference; no fixed attachment suite is required.", "DESIGN_REFERENCE", file);
    }
  };
  try {
    switch (command) {
      case "health": checkHealth(); break;
      case "plans": issues.push(...checkPlanPackages(root).issues); break;
      case "architecture": checkArchitecture(); issues.push(...checkProjectContracts(root)); break;
      case "project": issues.push(...checkProjectContracts(root)); break;
      case "adapters": checkAdapters(); break;
      case "design": if (!target) throw new Error("check design requires a project-relative design file or artifact directory"); else checkDesign(target); break;
      case "taste":
        if (!target) throw new Error("check taste requires a project-relative file or directory");
        return scanTaste(root, [target]);
      case "all": checkHealth(); checkAdapters(); break;
      default: throw new Error("Usage: check <health|plans|architecture|design|taste|adapters|project|all> [target] [--json] [--root path]");
    }
  } catch (error) { fail(error instanceof Error ? error.message : String(error), "Correct the reported input or project contract; diagnostics do not authorize repair.", "CHECK_ERROR"); }
  return { ok: issues.every((issue) => issue.severity === "warning"), scope: command, issues, evidenceLevel: "repository_checked" };
}

export function runCheckCommand(args: string[]): CheckResult {
  const rootIndex = args.indexOf("--root");
  const root = requireHarnessRoot({ root: rootIndex >= 0 ? args[rootIndex + 1] : undefined });
  return runChecks(root, args[0] ?? "health", args[1]?.startsWith("--") ? undefined : args[1]);
}
export function runCheckCli(): void {
  try {
    const result = runCheckCommand(process.argv.slice(2));
    const locale = commandLocale(process.argv.slice(2));
    if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
    else {
      if (result.coverage) console.log(tasteSummary(result.coverage, locale === "zh-CN"));
      else console.log(locale === "zh-CN" ? `Lumine 检查 ${result.scope}：${result.ok ? "通过" : "未通过"}` : `Lumine check ${result.scope}: ${result.ok ? "passed" : "failed"}`);
      for (const issue of result.issues) console.log(formatHumanIssue(issue, locale));
    }
    if (!result.ok) process.exitCode = 1;
  } catch (error) { console.error(formatCommandError(error, commandLocale(process.argv.slice(2)))); process.exitCode = 2; }
}
