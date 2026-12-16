import { createHash, randomUUID } from "node:crypto";
import { execSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadProjectConfig, resolveProjectPath } from "./project-config.ts";
import { checkPlanPackages } from "./plans-manager.ts";
import { analyzeChangeLens } from "../wiki/change-lens.ts";
import { checkWiki } from "../wiki/engine.ts";
import { isTasteCandidate, runChecks, scanTaste, tasteSummary, type TasteCoverage } from "../check-main.ts";
import { gitPrefix, runGit, workingChanges, type ChangedWorkspaceFile } from "./git-changes.ts";
export type { ChangedWorkspaceFile } from "./git-changes.ts";

export interface WorkspaceState {
  fingerprint: string;
  codeFingerprint: string;
  unavailableRepositories: string[];
  isGit: boolean;
  changedFiles: ChangedWorkspaceFile[];
  changedCodeFiles: ChangedWorkspaceFile[];
  changedUiFiles: ChangedWorkspaceFile[];
  changedWikiFiles: ChangedWorkspaceFile[];
}

export interface VerifyStepResult {
  name: string;
  ok: boolean;
  summary: string;
  details?: string[];
  level?: "info" | "warning";
  coverage?: TasteCoverage;
}

export interface VerifyReceipt {
  schemaVersion: 1;
  ok: boolean;
  workspaceFingerprint: string;
  commandStatus: "passed" | "failed" | "skipped" | "not-configured";
  verifiedAt: string;
  checks: VerifyStepResult[];
  needsSyncDocs: string[];
  changedCodeCount: number;
}

const DOC_ONLY_EXT = /\.(?:md|txt)$/i;
const slash = (value: string): string => value.split(path.sep).join("/");
const sha = (value: string | Buffer): string => createHash("sha256").update(value).digest("hex");

const REFERENCE_ATTACHMENT = /^docs\/references\/.*\.(?:pdf|docx?|xlsx?|pptx?|od[tps]|png|jpe?g|webp|gif|avif|bmp|tiff?|mp[34]|mov|wav|webm)$/i;
const fingerprint = (parts: string[]): string => parts.length ? sha(JSON.stringify(parts.sort())) : "clean";

function fileDigest(file: string): string {
  try {
    const stat = lstatSync(file);
    if (stat.isSymbolicLink()) return `link:${sha(readlinkSync(file))}`;
    if (!stat.isFile()) return "non-file";
    const content = stat.size <= 2_000_000 ? sha(readFileSync(file)) : `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
    return `${stat.mode & 0o777}:${content}`;
  } catch { return "unreadable"; }
}

export function computeWorkspaceState(root: string): WorkspaceState {
  const config = loadProjectConfig(root);
  const wikiRoot = slash(config.wiki.root).replace(/\/$/, "");
  const changedFiles: ChangedWorkspaceFile[] = [];
  const changedWikiFiles: ChangedWorkspaceFile[] = [];
  const changedCodeFiles: ChangedWorkspaceFile[] = [];
  const unavailableRepositories: string[] = [];
  const hashParts: string[] = [], codeParts: string[] = [];

  for (const repo of config.repositories) {
    const repoRoot = resolveProjectPath(root, repo.path, "repository.path");
    const prefix = gitPrefix(repoRoot);
    const changes = prefix === null ? null : workingChanges(repoRoot, repo.id, prefix);
    if (!changes) {
      unavailableRepositories.push(repo.id);
      hashParts.push(JSON.stringify([repo.id, "unavailable"]));
      continue;
    }
    // Receipts cover the registered subtree and index too. Keep these out of the
    // turn's code-only baseline so staging or committing docs cannot trigger Stop.
    const tree = runGit(repoRoot, ["rev-parse", "--verify", "--quiet", "HEAD:./"])?.trim();
    const staged = runGit(repoRoot, ["diff", "--cached", "--raw", "--no-abbrev", "--no-renames", "--relative", "-z", "--", "."]);
    hashParts.push(JSON.stringify([repo.id, repo.path, tree, staged === null ? null : sha(staged)]));
    for (const file of changes) {
      changedFiles.push(file);
      const digest = file.status === "deleted" ? "deleted" : fileDigest(path.join(repoRoot, file.path));
      const part = JSON.stringify([repo.id, file.status, file.path, digest]);
      hashParts.push(part);
      const rel = path.posix.join(slash(repo.path), file.path);
      if (rel === wikiRoot || rel.startsWith(`${wikiRoot}/`)) {
        changedWikiFiles.push(file);
        continue;
      }
      if (rel === ".lumine/wiki.lock.json" || /^docs\/(?:plans|specs|product-specs|exec-plans|validation)\//.test(rel)) continue;
      if (REFERENCE_ATTACHMENT.test(file.path) || REFERENCE_ATTACHMENT.test(rel)) continue;
      if (DOC_ONLY_EXT.test(file.path) && (file.path.startsWith("docs/") || /^(?:README|AGENTS|CHANGELOG|SECURITY)/i.test(file.path))) continue;
      changedCodeFiles.push(file);
      codeParts.push(part);
    }
  }
  const changedUiFiles = changedCodeFiles.filter((f) => f.status !== "deleted" && isTasteCandidate(f.path));
  return {
    fingerprint: fingerprint(hashParts),
    codeFingerprint: fingerprint(codeParts),
    unavailableRepositories,
    isGit: unavailableRepositories.length < config.repositories.length,
    changedFiles,
    changedCodeFiles,
    changedUiFiles,
    changedWikiFiles,
  };
}

export function verifyReceiptPath(root: string): string {
  return resolveProjectPath(root, ".lumine/local/verify-receipt.json", "verify receipt");
}

export function readVerifyReceipt(root: string): VerifyReceipt | null {
  const file = verifyReceiptPath(root);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as VerifyReceipt;
    if (parsed && parsed.schemaVersion === 1 && typeof parsed.workspaceFingerprint === "string") {
      return parsed;
    }
  } catch { /* ignore unreadable receipt */ }
  return null;
}

export function hasValidVerifyReceipt(root: string, workspaceFingerprint: string): boolean {
  const receipt = readVerifyReceipt(root);
  if (!receipt || receipt.ok !== true || receipt.workspaceFingerprint !== workspaceFingerprint || !Array.isArray(receipt.checks)) return false;
  if (!receipt.checks.length || receipt.checks.some((step) => step?.ok !== true || typeof step.name !== "string")) return false;
  const commands = loadProjectConfig(root).verify?.commands ?? [];
  if (!commands.length) return receipt.commandStatus === "not-configured";
  if (receipt.commandStatus !== "passed") return false;
  const executed = receipt.checks.filter((step) => step.name.startsWith("cmd:"));
  return executed.length === commands.length && executed.every((step, i) => step.name === `cmd:${commands[i]}`);
}

function writeVerifyReceipt(root: string, receipt: VerifyReceipt): void {
  const file = verifyReceiptPath(root);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  writeFileSync(tmp, JSON.stringify(receipt, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
}

export function runVerify(root: string, options: { skipCommands?: boolean; designTarget?: string } = {}): VerifyReceipt {
  const config = loadProjectConfig(root);
  const state = computeWorkspaceState(root);
  const checks: VerifyStepResult[] = [];

  const zh = config.locale === "zh-CN";
  if (state.unavailableRepositories.length) {
    const ids = state.unavailableRepositories.join(", ");
    checks.push({
      name: "git", ok: true, level: "warning",
      summary: zh
        ? `${ids} 缺少 Git 增量依据，无法核对这些目录的代码变更和 UI 扫描范围。`
        : `Git change data unavailable for ${ids}. Code changes and incremental UI coverage are unknown there.`,
    });
  }

  // 1. Project health & instruction/skill contracts
  const health = runChecks(root, "health");
  checks.push({
    name: "health",
    ok: health.ok,
    summary: health.ok ? "Project health & contracts passed" : `${health.issues.length} health issue(s)`,
    ...(health.ok && health.issues.length ? { level: "warning" as const } : {}),
    ...(health.issues.length ? { details: health.issues.map((i) => `[${i.code}] ${i.message}`) } : {}),
  });

  // 2. Repo Wiki link / symbol / lockfile check
  try {
    const wiki = checkWiki(root);
    const wikiOk = wiki.status === "passed";
    checks.push({
      name: "wiki",
      ok: wikiOk,
      summary: wikiOk ? "Wiki verified" : `${wiki.issues.length} wiki issue(s)`,
      ...(wiki.issues.length ? { details: wiki.issues.slice(0, 15).map((i) => `[${i.code}] ${i.document ? `${i.document}: ` : ""}${i.message}`) } : {}),
    });
  } catch (error) {
    checks.push({
      name: "wiki",
      ok: false,
      summary: error instanceof Error ? error.message : String(error),
    });
  }

  // 3. Plans & Designs packages contract check
  const planCheck = checkPlanPackages(root);
  checks.push({
    name: "plans",
    ok: planCheck.ok,
    summary: planCheck.ok ? `Plans & Designs passed (${planCheck.packages.length} packages)` : `${planCheck.issues.length} plan issue(s)`,
    ...(planCheck.ok && planCheck.issues.length ? { level: "warning" as const } : {}),
    ...(planCheck.issues.length ? { details: planCheck.issues.map((i) => `[${i.code}] ${i.path ? `${i.path}: ` : ""}${i.message}`) } : {}),
  });

  // 4. Source hints cannot establish rendered UI quality.
  const targets = state.changedUiFiles.map((file) => {
    const repo = config.repositories.find((r) => r.id === file.repoId)!;
    return path.posix.join(slash(repo.path), file.path);
  });
  const taste = scanTaste(root, targets, 20);
  const details = [
    ...taste.issues.map((issue) => `[${issue.code}] ${issue.message}`),
    ...taste.coverage.unscanned.map((file) => zh ? `超出上限，未扫描 ${file}` : `Not scanned (limit): ${file}`),
  ];
  checks.push({
    name: "taste",
    ok: taste.ok,
    ...(taste.ok ? { level: details.length ? "warning" as const : "info" as const } : {}),
    coverage: taste.coverage,
    summary: tasteSummary(taste.coverage, zh),
    ...(details.length ? { details } : {}),
  });

  // 5. Optional explicit design artifact check
  if (options.designTarget) {
    const design = runChecks(root, "design", options.designTarget);
    checks.push({
      name: "design",
      ok: design.ok,
      summary: design.ok ? `Design verified (${options.designTarget})` : `${design.issues.length} design issue(s)`,
      ...(design.issues.length ? { details: design.issues.map((i) => `[${i.code}] ${i.message}`) } : {}),
    });
  }

  // 6. Configured project verify commands
  const verifyCommands = config.verify?.commands ?? [];
  let commandStatus: VerifyReceipt["commandStatus"] = !verifyCommands.length ? "not-configured" : options.skipCommands ? "skipped" : "passed";
  if (commandStatus === "passed") {
    for (const cmd of verifyCommands) {
      try {
        execSync(cmd, { cwd: root, stdio: "pipe", encoding: "utf8", timeout: 180_000 });
        checks.push({ name: `cmd:${cmd}`, ok: true, summary: `Passed: ${cmd}` });
      } catch (error) {
        commandStatus = "failed";
        const err = error as { stdout?: string; stderr?: string; message?: string };
        const tail = [err.stderr, err.stdout].filter(Boolean).join("\n").trim().split(/\r?\n/).slice(-8);
        checks.push({
          name: `cmd:${cmd}`,
          ok: false,
          summary: `Failed: ${cmd}`,
          details: tail.length ? tail : [err.message ?? "Command exited non-zero"],
        });
      }
    }
  } else {
    checks.push({
      name: "commands", ok: true, level: "info",
      summary: commandStatus === "skipped"
        ? (zh ? `已跳过 ${verifyCommands.length} 条项目验证命令。` : `Skipped ${verifyCommands.length} project command(s).`)
        : (zh ? "未配置项目验证命令。" : "No project commands configured."),
    });
  }

  // 7. Change Lens awareness for Wiki impact
  let needsSyncDocs: string[] = [];
  try {
    const lens = analyzeChangeLens(root, { range: "working" });
    needsSyncDocs = lens.affectedDocuments.map((d) => d.id);
  } catch { /* non-fatal */ }

  const ok = checks.every((c) => c.ok);
  const receipt: VerifyReceipt = {
    schemaVersion: 1,
    ok,
    workspaceFingerprint: state.fingerprint,
    commandStatus,
    verifiedAt: new Date().toISOString(),
    checks,
    needsSyncDocs,
    changedCodeCount: state.changedCodeFiles.length,
  };
  writeVerifyReceipt(root, receipt);
  return receipt;
}
