import { readFileSync } from "node:fs";
import path from "node:path";
import { readRootManifest, requireHarnessRoot } from "./root-resolver.ts";
import { globalSkillAssetRoots } from "./runtime-layout.ts";
import { commandLocale, formatCommandError, formatHumanIssue } from "./messages.ts";
import { archivePlanPackage, checkPlanPackages, createPlanPackage, findPlanPackage, listPlanPackages } from "./plans-manager.ts";
import { runVerify } from "./verify-runner.ts";

function distributionVersion(value: unknown): string | null {
  return typeof value === "string" && /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(value) ? value : null;
}

function globalSkillVersion(): string | null {
  for (const assets of globalSkillAssetRoots()) {
    try {
      const manifest = JSON.parse(readFileSync(path.join(assets, "harness/root.json"), "utf8"));
      const version = manifest?.kind === "lumine-root" && distributionVersion(manifest.distributionVersion);
      if (version) return version;
    } catch { /* An unreadable installation must not hide a valid fallback. */ }
  }
  return null;
}

function versions(root: string) {
  return {
    projectVersion: distributionVersion(readRootManifest(root).distributionVersion),
    globalVersion: globalSkillVersion()
  };
}

function flagValue(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  if (!args[index + 1] || args[index + 1].startsWith("--")) throw new Error(`${name} requires a value.`);
  return args[index + 1];
}

export function runWorkflowCommand(args: string[]): unknown {
  const rootArg = flagValue(args, "--root");
  const root = requireHarnessRoot({ root: rootArg });
  const command = args[0] ?? "help";

  if (command === "version" || command === "--version") return versions(root);

  if (command === "verify") {
    const skipCommands = args.includes("--skip-commands");
    const designTarget = flagValue(args, "--design");
    return runVerify(root, { skipCommands, designTarget });
  }

  if (command === "plan") {
    const sub = args[1] ?? "list";
    if (sub === "list") {
      const includeArchived = args.includes("--archived") || args.includes("--all");
      const plans = listPlanPackages(root, { includeArchived });
      return { plans };
    }
    if (sub === "show") {
      const slug = args[2];
      if (!slug || slug.startsWith("--")) throw new Error("Usage: plan show <name>");
      const pkg = findPlanPackage(root, slug);
      if (!pkg) throw new Error(`Plan package not found: ${slug}`);
      return pkg;
    }
    if (sub === "new") {
      if (args.includes("--single")) {
        throw new Error("Single-file plans have been retired. Use the unified 4-folder package (`plan new <name>`) for planned work, or handle tiny scoped fixes directly without docs/plans/.");
      }
      const slug = args[2];
      if (!slug || slug.startsWith("--")) throw new Error("Usage: plan new <name> [--title \"...\"]");
      const title = flagValue(args, "--title");
      const multi = args.includes("--multi");
      return createPlanPackage(root, slug, { title, mode: multi ? "multi" : "package" });
    }
    if (sub === "archive") {
      const slug = args[2];
      if (!slug || slug.startsWith("--")) throw new Error("Usage: plan archive <name>");
      return archivePlanPackage(root, slug);
    }
    if (sub === "check") {
      return checkPlanPackages(root);
    }
    throw new Error("Usage: plan <list|new|show|check|archive> [slug] [--title ...] [--multi] [--archived] [--json]");
  }

  throw new Error("Usage: version [--json] | verify [--skip-commands] [--design <path>] [--json] | plan <list|new|show|check|archive> ...");
}

export function runWorkflowCli(): void {
  const argv = process.argv.slice(2);
  const locale = commandLocale(argv);
  const zh = locale === "zh-CN";
  const jsonOut = argv.includes("--json");
  try {
    const result = runWorkflowCommand(argv);
    if (jsonOut) {
      console.log(JSON.stringify(result, null, 2));
      if (result && typeof result === "object" && "ok" in result && (result as { ok: boolean }).ok === false) {
        process.exitCode = 1;
      }
      return;
    }
    if (argv[0] === "version" || argv[0] === "--version") {
      const { projectVersion, globalVersion } = result as ReturnType<typeof versions>;
      const unknown = zh ? "未知" : "unknown";
      console.log(`${zh ? "项目版本" : "Project version"}  ${projectVersion ?? unknown}`);
      console.log(`${zh ? "全局 Skill 版本" : "Global Skill version"}  ${globalVersion ?? unknown}`);
      return;
    }
    if (argv[0] === "verify") {
      const receipt = result as ReturnType<typeof runVerify>;
      const partial = receipt.commandStatus === "skipped";
      console.log(zh
        ? `Lumine 验证：${!receipt.ok ? "未通过" : partial ? "部分完成，已跳过项目命令" : "已执行检查通过"}`
        : `Lumine verify: ${!receipt.ok ? "failed" : partial ? "partial (project commands skipped)" : "executed checks passed"}`);
      for (const check of receipt.checks) {
        console.log(`  [${check.level?.toUpperCase() ?? (check.ok ? "OK" : "FAIL")}] ${check.name}: ${check.summary}`);
        for (const line of check.details ?? []) console.log(`    - ${line}`);
      }
      if (receipt.needsSyncDocs.length > 0) {
        console.log(zh
          ? `  [提示] 受本次改动影响且待复核同步的 RepoWiki：${receipt.needsSyncDocs.join(", ")}`
          : `  [Note] RepoWiki pages potentially impacted by changes: ${receipt.needsSyncDocs.join(", ")}`);
      }
      if (!receipt.ok) process.exitCode = 1;
      return;
    }
    if (argv[0] === "plan") {
      const sub = argv[1] ?? "list";
      if (sub === "list") {
        const { plans } = result as { plans: ReturnType<typeof listPlanPackages> };
        if (!plans.length) {
          console.log(zh ? "当前没有方案与任务包（docs/plans/）。" : "No plan packages found under docs/plans/.");
          return;
        }
        for (const p of plans) {
          const taskProgress = p.tasksSummary ? `${p.tasksSummary.done}/${p.tasksSummary.total} tasks` : "no tasks";
          console.log(`- ${p.slug} [${p.status}] ${p.title} (${p.designBoards.length} design, ${taskProgress}, ${p.acceptance.length} AC) -> ${p.rootPath}`);
        }
        return;
      }
      if (sub === "check") {
        const { ok, issues } = result as ReturnType<typeof checkPlanPackages>;
        console.log(zh ? `方案与任务包检查：${ok ? "通过" : "发现问题"}` : `Plan check: ${ok ? "passed" : "failed"}`);
        for (const issue of issues) console.log(formatHumanIssue(issue, locale));
        if (!ok) process.exitCode = 1;
        return;
      }
      console.log(JSON.stringify(result, null, 2));
      return;
    }
  } catch (error) {
    console.error(formatCommandError(error, locale));
    process.exitCode = 2;
  }
}
