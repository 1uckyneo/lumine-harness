import { findHarnessRoot } from "./root-resolver.ts";
import { loadProjectConfig } from "./project-config.ts";
import type { ContractIssue } from "./documents.ts";
export type Locale = "zh-CN" | "en";
export function commandLocale(args: string[]): Locale {
  try { const index = args.indexOf("--root"); const root = index >= 0 ? args[index + 1] : findHarnessRoot(); return root ? loadProjectConfig(root).locale : "en"; } catch { return "en"; }
}
const ZH: Record<string, [string, string]> = {
  MISSING_ASSET: ["项目所需文件缺失或为空。", "核对配置指向的文件，恢复缺失内容；不要覆盖已有人工修改。"],
  CONFIG_VERSION: ["项目配置尚未完成版本升级。", "使用初始化入口检查升级提案与恢复日志，再继续迁移。"],
  MISSING_SKILL: ["规范 Skill 缺失或格式无效。", "检查 root.json 的 skills 路径，并恢复该 Skill 的名称、说明和正文。"],
  INVALID_SKILL: ["项目 Skill 的名称、说明或身份存在冲突。", "按报告的路径修复规范文件，不创建另一套宿主副本。"],
  MISSING_RUNTIME: ["当前 Runtime 文件不完整。", "安装完整分发包；源码仓应从 TypeScript 重新构建。"],
  DESIGN_REFERENCE: ["设计材料引用的本地文件不存在。", "恢复或更新实际使用的引用；不要求补齐固定附件套件。"],
  PROJECT_CONTRACT: ["项目专属规则没有满足。", "核对仓库边界、所选 Adapter 和文档约定；检查失败不授权修改业务规则。"],
  ADAPTER_SCHEMA: ["Adapter 能力说明的版本无效。", "恢复分发包提供的能力说明文件。"],
  ADAPTER_CONTRACT: ["Adapter 能力说明缺少必要字段。", "恢复完整契约，并区分配置、静态检查和真实运行证据。"],
  ADAPTER_EVIDENCE: ["Adapter 的证据状态无效。", "使用合法状态，不把静态测试写成真实宿主已生效。"],
  MISSING_ADAPTER: ["所选 Adapter 没有对应能力声明。", "核对项目所选宿主与安装的分发包。"],
  TASTE_READ_ERROR: ["无法读取待扫描的文件或目录。", "检查路径、文件类型和读取权限。"],
  VISIBLE_PLACEHOLDER: ["界面源码可能含有用户可见的临时文案。", "在真实页面核对是否可见，再按当前授权范围处理。"],
  PLAN_DESIGN_MISSING: ["方案包引用的设计文件不存在。", "核对 docs/plans/<方案名称>/design/ 中的相对路径。"],
  PLAN_STRUCTURE_MIXED: ["方案包同时存在外层 spec.md/tasks.md 与 specs/tasks 目录。", "建议将正文统一收拢到 specs/ 与 tasks/ 目录，避免双轨维护。"],
  HUMAN_ACCEPTANCE_PREMATURE: ["该验收项标记为已验收，但缺少签收依据。", "仅在用户明确签收本项后记录 approved，在本项证据栏注明“用户已签收”和确认内容。"],
  ACCEPTANCE_ID_DUPLICATE: ["同一方案内的验收编号重复，无法区分签收范围。", "为不同验收项分配独立编号，再核对每项证据。"],
  ACCEPTANCE_STATUS_UNKNOWN: ["验收状态无法识别，暂按待完成显示。", "请核对对应验收项和状态列。"],
  ACCEPTANCE_CONFLICT: ["同一验收项有不同结果，当前显示第一条记录。", "请在验收汇总中保留当前结果，历史说明移到汇总之外。"],
  PLAN_INDEX_DUPLICATE: ["目录中重复引用了同一项。", "请保留一条目录链接，其他引用可移至正文。"],
  PLAN_INDEX_INVALID: ["目录中的链接失效或指向其他分组。", "请核对目标路径，跨组引用可移到目录小节之外。"],
  PLAN_DOC_TITLE_MISMATCH: ["方案包文档标题、文件名与目录链接文字不一致（标签页显示 H1，目录显示链接文字）。", "请让文档 H1 包含文件名核心（去掉编号前缀），并让总览目录链接文字与 H1 或文件名一致。"],
  CHECK_ERROR: ["检查未能完成。", "核对下方目标、路径或配置错误；失败不自动授予修复权限。"]
};
export function formatHumanIssue(issue: ContractIssue, locale: Locale): string {
  const prefix = issue.severity === "warning" ? (locale === "en" ? "[warning] " : "[提醒] ") : "";
  if (locale === "en") return `${prefix}${issue.code}: ${issue.message}\nNext: ${issue.remediation}`;
  const [description, next] = ZH[issue.code] ?? ["发现需要复核的问题。", "按当前授权范围核对该问题；不要将检查状态当作人工验收。"];
  return `${prefix}${issue.code}: ${description}${issue.path ? `\n文件：${issue.path}` : ""}\n下一步：${next}\n详情：${issue.message}`;
}
export function formatCommandError(error: unknown, locale: Locale): string {
  const detail = error instanceof Error ? error.message : String(error);
  if (locale === "en") return `${detail}\nReview the command arguments, Harness root, and file paths before retrying.`;
  let guidance = "核对命令参数、项目根目录与文件格式，再重试。";
  if (/PLAN_SLUG_INVALID/i.test(detail)) guidance = "请使用简洁的中文或字母数字名称，避开 archive、index、README 等保留名和路径分隔符。";
  if (/collid|ambiguous|ALREADY_EXISTS/i.test(detail)) guidance = "目标名称或路径已存在冲突，请选择不同的名称。";
  return `操作未完成。${guidance}\n技术详情：${detail}`;
}
