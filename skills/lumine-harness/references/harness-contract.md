# 项目合同

## 公共入口与存储

- `.lumine/root.json` 标识项目根；`.lumine/project.json` 管理语言、仓库、验证命令与知识配置。
- `.lumine/writing-guides/` 存放项目所选语言的文档和界面文案指南。按根标记中的 `runtime` 定位，未指定时使用 `.lumine`。
- `.agents/skills/` 分发四个日常规范入口：`lumine-plan`、`lumine-run`、`lumine-knowledge`、`lumine-design`。追问与领域建模模块随规划能力内置；项目有本地开发服务时按需经用户确认生成 `.agents/skills/dev-servers/`，不要求全局安装。初始化维护使用 `lumine-harness`。
- `AGENTS.md` 作为常驻会话的精简地图入口（目标 ≤ 120 行，复杂多仓上限 ≤ 150 行），保留基础安全与授权边界、必要仓库身份、最小阶段门禁、固定“规范入口”章节以及按任务直达四个日常 Skill（与可选 `dev-servers`）的路由。编辑前完整读取适用规范、模板与示例，不依赖搜索命中。
- 架构地图和详细规范进入 `docs/repowiki/`，不默认生成根 `ARCHITECTURE.md` 或独立 `docs/FRONTEND.md`。旧文件按 [迁移策略](migration-policy.md) 先迁独有内容、修复引用，无法安全退休则保留并报告。
- **项目文档**
  - `docs/repowiki/`：用 Markdown 记录项目现状（含 `README.md`、`features/`、`architecture/`、`decisions/`、`guides/`）；不存放 JSON、脚本或图片。
  - `docs/plans/`：统一四目录方案包（`docs/plans/<方案名称>/{specs/,tasks/,design/,validation/}`）与已完成归档（`docs/plans/archive/`）；明确小修与纯问答直接处理，不进入 `docs/plans/`。
- `.lumine/wiki.lock.json` 保存单一文件与符号级指纹基线；`.lumine/wiki-navigation.json` 保存可选阅读导航编排；`.lumine/local/` 仅保存本机运行态（如验证回执、阅读器/开发服务状态）与受保护私有资料，不可当作随意清理的缓存。

## 资料角色与效力

- `specs/`（`specs/README.md` + `specs/<模块规格名>.md`）保存产品与技术方案的目标、范围、场景、业务规则、关键技术选型、设计回写链接和可观察 AC 列表。
- `tasks/`（`tasks/README.md` + `tasks/<任务名>.md`）承接已确认规格，以分阶段 `[NEW]/[MODIFY]/[DELETE]` 文件级蓝图与 `- [ ]` 复选框维护实施安排与验证计划。
- `design/` 保存按需制作的离线多板 HTML 原型或 [Open Artifacts](https://open-artifacts.ai/zh/) 工程目录（`design/open-artifacts/<名称>/`）。
- `validation/` 保存分层验收记录（`README.md`、可选 `*.md`）与实机截图/日志证据。
- `docs/repowiki/` 保存已核实现状、已交付并升格的长期产品功能（`features/`）、系统架构、长期决定（ADR）与开发运行指南。AGENTS 明确授权的指南保持规范效力，普通知识同步不得根据遗留代码放宽规范；已确认术语和长期决定不等于已落地实现。

## 身份与语言

- 方案包使用稳定 `id` 与人类可读目录名；验收使用显式 `AC-001` 编号；RepoWiki 文档通过 Frontmatter `id` 与 `<a id="..."></a>` 维护稳定身份。
- 项目 `locale` 为 `zh-CN` 或 `en`，在提案和指纹前确定。当 `locale: zh-CN` 时，新建的 `docs/plans/<方案名称>/`、`specs/*.md`、`tasks/*.md` 与 `docs/repowiki/**/*.md` 文件名默认使用简洁简体中文（保留 4 个英文分类目录 `features/`、`architecture/`、`decisions/`、`guides/`、`README.md` 与必要技术专有名词）。文件名遵守跨平台安全字符集（兼容 Windows），改名保留稳定 `id` 与别名映射。

## 工作流与客观验证

- 完整产品/架构工作由用户自然对话驱动，Agent 自主按阶段读取对应 Skill，沿 **Specs →（按需 Design 回写 Specs）→ Tasks → Run & Verify → 人工验收后按内容沉淀知识并归档** 推进，按 [阶段交接](../assets/skills/lumine-plan/references/stage-handoff.md) 执行弹性把关；阶段内自主执行。明确小修、纯问答和仅诊断不强制建立方案包。
- 实施与验证通过无状态客观命令 `./.lumine/cli verify` 与 `./.lumine/cli wiki lens` 完成；宿主 Stop Gate 依据真实工作区指纹与最新验证回执（`.lumine/local/verify-receipt.json`）做 1-shot 提醒并自动熔断，不维护人工填表状态机。
- 自动化测试、运行/实机、知识同步与人工验收分层报告。用户可手改或在对话中整批、逐项验收。Agent 按 `lumine-run` 记录明确结论，不自行批准。

## 知识与视觉表达

- Markdown 与 Mermaid 文本是唯一真源。**Lumine 阅读器**（`./.lumine/cli wiki reader start`）内置离线 Mermaid 图解，流程图优先直连或直角转弯，必要时可用曲线。支持原生 5 色 GFM Alerts、`[NEW]/[MODIFY]/[DELETE]` 徽章、`yaml lumine` 结构化视图、默认展开的 `html lumine` 离线交互画布、文本检索、复制与离线导出（`wiki export --offline`）。
