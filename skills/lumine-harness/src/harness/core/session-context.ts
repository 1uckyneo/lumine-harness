import { requireHarnessRoot, readRootManifest } from "./root-resolver.ts";
import { loadProjectConfig } from "./project-config.ts";
import { buildSharedSkillCatalog } from "./skill-catalog.ts";
import { listPlanPackages } from "./plans-manager.ts";
import type { HarnessHookInput, HarnessProduct } from "./contracts.ts";

export interface SessionContextInput extends Partial<HarnessHookInput> { root?: string; prompt?: string; product?: HarnessProduct; }

export function buildSessionStartContext(input: SessionContextInput = {}): string {
  const root = input.root ?? requireHarnessRoot(input);
  const manifest = readRootManifest(root);
  const config = loadProjectConfig(root);
  const zh = config.locale === "zh-CN";
  const wikiRoot = config.wiki.root.replace(/\/$/, "");
  const lines = zh ? [
    "Lumine 项目上下文：",
    `- 根目录：${root} | 规则入口：根 ${manifest.instructions} | 规范 Skill：${manifest.skills}（./.lumine/cli skills search <query>）。`,
    `- 角色分工：lumine-plan（统一四目录方案包 docs/plans/<方案名称>/{specs/,design/,tasks/,validation/}）、lumine-design（离线多页 HTML 原型 / Open Artifacts 设计工程 / 原位前端）、lumine-run（实施、无插件直读设计产物、UI 与代码审查、分层验收与按内容选择 ${wikiRoot}/{features,architecture,decisions,guides}/ 沉淀知识）、lumine-knowledge（RepoWiki ${wikiRoot}/ 与 Lumine 阅读器）。`,
    `- 阶段交接：按 ${manifest.skills}/lumine-plan/references/stage-handoff.md 推进；用户通常直接用自然语言聊需求或给出项目内外初稿路径，无需点名 Skill 或内部目录；按当前意图自主读取对应 Skill，复杂改动在 docs/plans/<方案名称>/ 分步确认 specs/、按需 design/ 与 tasks/，用户审完方案直说开工且拆解无超预期风险时补齐 tasks/ 后顺滑实施；明确的小范围修复或纯问答直接处理，不制造额外流程仪式。`,
    "- 知识与验证：按需使用 ./.lumine/cli wiki query <query> 或直接读源码，冲突时以源码为准；改动代码后运行 ./.lumine/cli verify（Windows 用 node .lumine/core/workflow-cli.mjs verify）完成项目健康、RepoWiki 校验、方案包检查、UI taste 与配置命令验证，并用 ./.lumine/cli wiki lens 查看源码到 RepoWiki 的影响映射。",
    "- 可视化审阅：运行 ./.lumine/cli wiki reader start（Windows 用 node .lumine/wiki.mjs reader start）打开 Lumine 阅读器（项目知识 | 项目方案 | 变更透视），支持源码直达、从 specs/ 直达设计预览与离线导出（wiki export --offline --out <新目录>）。"
  ] : [
    "Lumine project context:",
    `- Root: ${root} | Rules: root ${manifest.instructions} | Canonical Skills: ${manifest.skills} (./.lumine/cli skills search <query>).`,
    `- Roles: lumine-plan (unified 4-folder packages docs/plans/<plan-name>/{specs/,design/,tasks/,validation/}), lumine-design (offline multi-HTML prototypes / Open Artifacts folders / in-place frontend UI), lumine-run (implementation, plugin-free design handoff reading, UI and code review, layered acceptance, and selective knowledge updates in ${wikiRoot}/{features,architecture,decisions,guides}/), lumine-knowledge (RepoWiki ${wikiRoot}/ & Lumine Reader).`,
    `- Stage handoff: follow ${manifest.skills}/lumine-plan/references/stage-handoff.md; users describe goals or point to internal/external draft files in plain language without naming Skills or folders—pick and read the matching Skill autonomously, confirm specs/, optional design/, and tasks/ under docs/plans/<plan-name>/ for major work (or record tasks/ and proceed smoothly when the user approves specs/design and asks to build directly without unexpected risk), and handle small scoped fixes and pure Q&A directly without ceremony.`,
    "- Knowledge & verification: query ./.lumine/cli wiki query <query> or inspect source directly; after code edits run ./.lumine/cli verify (Windows: node .lumine/core/workflow-cli.mjs verify) for health, RepoWiki checks, plan checks, UI taste, and configured verification commands, and ./.lumine/cli wiki lens for symbol-to-RepoWiki impact.",
    "- Visual review: run ./.lumine/cli wiki reader start (Windows: node .lumine/wiki.mjs reader start) to open Lumine Reader (RepoWiki | Project Plans | Change Lens) with source drawers, design jumping from specs/, and offline export (wiki export --offline --out <new-dir>)."
  ];
  if (manifest.runtime && manifest.runtime !== ".lumine") {
    for (let i = 0; i < lines.length; i++) lines[i] = lines[i].replaceAll("node .lumine/", () => "node " + manifest.runtime + "/");
  }
  if (manifest.migrationStatus && manifest.migrationStatus !== "complete") {
    lines.push(zh ? "- 迁移尚未完整收口：请完成核实并执行 finalize。" : "- Migration is not fully complete: verify and finalize the active migration.");
  }
  if (input.prompt) lines.push(buildSharedSkillCatalog(root, { query: input.prompt, limit: 3 }));
  const activePlans = listPlanPackages(root).filter((p) => !p.archived);
  if (activePlans.length) {
    lines.push(zh ? "- 进行中方案与任务包（按目标选择，不自动全部加载）：" : "- Active plan packages (select by goal; do not load all):");
    lines.push(...activePlans.slice(0, 8).map((p) => `  - ${p.rootPath} [${p.status}] ${p.title}`));
  }
  return lines.join("\n");
}
