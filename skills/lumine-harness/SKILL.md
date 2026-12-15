---
name: lumine-harness
description: Adopt, migrate, or upgrade Lumine Harness in a single- or multi-repository project; initialize project workflow, language, shared Skills, knowledge, and host adapters. 用于项目首次采用、迁移与升级，不代替日常规划或实施。
---

# Lumine Harness

Lumine Harness helps people and Agents understand a project, preserve boundaries, resume work, and verify delivery. Lumine 中文写作“[卢米安](https://www.zhihu.com/people/thrulife2gether)”。

## Choose the project language / 选择项目语言

Use explicit user choice first, then existing project locale. For a new conversational setup, offer `zh-CN` or `en` if no choice is established; non-interactive setup defaults to `en` and states this in its proposal. Resolve language before selecting assets or calculating proposal hashes. Applying a proposal does not choose language again.

优先采用用户明确选择，其次已有项目语言。新项目未有选择时提供 `zh-CN`／`en`；非交互默认英文并在提案中说明。语言必须在选取资产与计算提案指纹前确定，应用时不重新选择。

- **English:** read [Adoption and upgrades](references/en/adoption.md).
- **简体中文：**读取[采用与升级](references/adoption.md)。

For a new project, adoption, or upgrade, Lumine has **zero hard dependency** on [Open Artifacts](https://github.com/openartifactsai/open-artifacts) and does not maintain a static host compatibility table. Shared Open Artifacts folders live under `docs/plans/<plan-name>/design/open-artifacts/<name>/` (legacy `--open-artifact-dir` remains preserved on upgrades); teammates without Open Artifacts continue seamlessly via `specs/` and direct file reads. If a user explicitly asks to enable Open Artifacts during adoption, inspect the official repository's latest docs (`https://github.com/openartifactsai/open-artifacts`) for the current host and never auto-install external plugins.

新建项目、接入或升级已有仓库时，Lumine 对 [Open Artifacts](https://github.com/openartifactsai/open-artifacts) **零强依赖**，也不内置维护第三方宿主兼容表。团队共享的 Open Artifacts 产物约定放在 `docs/plans/<方案名称>/design/open-artifacts/<名称>/`（升级继续保留已有 `--open-artifact-dir`）；未安装 Open Artifacts 的成员可通过 `specs/` 与目录文件直读正常接力。若用户在改造时询问启用方式，由当前 Agent 查阅官方仓库最新文档核对自身宿主兼容情况，绝不静默安装外部插件。

Read only the language-specific references needed for the task. Inspect the actual target; do not copy an unrelated project's workflow. For installation and maintenance, reuse authorization for the same concrete scope; it does not bypass the product-stage confirmations installed in the project. Preserve project edits and constraints. Creating a proposal is not authorization to change external systems or publish.

按当前语言读取所需参考，检查实际目标，不从其他业务工程复制规则。安装维护可沿用同一具体范围的授权，但不能据此跳过项目产品流程中的阶段确认；保留项目修改和约束。提案不产生外部系统操作或发布授权。

Everyday project work uses the installed `lumine-plan`, `lumine-run`, `lumine-knowledge`, and `lumine-design` Skills. Checks are Runtime tools. When `inspect` detects local dev services (web/api/worker), optionally offer to generate a tailored project `.agents/skills/dev-servers/` Skill following [dev-servers recipe](references/dev-servers-recipe.md) ([English](references/en/dev-servers-recipe.md)). This entry owns initialization and maintenance, not another mandatory daily phase.

日常工作使用项目内四个 Skill：`lumine-plan`、`lumine-run`、`lumine-knowledge`、`lumine-design`。检查由 Runtime 提供；当 `inspect` 检测到项目包含前端、后端或 Worker 等本地开发服务时，可向用户提议按[服务启停扩展配方](references/dev-servers-recipe.md)生成项目专属 `.agents/skills/dev-servers/` Skill。本入口只负责初始化与维护。

Install the [stage handoff guidance](assets/skills/lumine-plan/references/stage-handoff.md): users talk naturally in one continuous conversation (sharing rough rules, brief feature requests, or internal/external draft files without naming Skills or folders), while the Agent selects matching Skills autonomously and applies flexible stage handoff over `docs/plans/<plan-name>/` (`specs/`, optional `design/` written back into `specs/`, phased `tasks/` blueprints, and `validation/`), then Run & Verify (promoting lasting capabilities into `docs/repowiki/features/` before archiving). Verification during or after Run needs no separate confirmation. Adoption and upgrades must reconcile conflicting active project guidance while preserving valid project constraints and historical evidence.

安装[阶段交接指导](assets/skills/lumine-plan/references/stage-handoff.md)：用户全程用自然语言对话（在对话框聊零散规则、一句话要完整方案或给出项目内外初稿路径，无需点名 Skill 或目录），由 Agent 自主按阶段选择 Skill 并执行弹性把关：复杂改动在 `docs/plans/<方案名称>/` 分步确认 `specs/`、按需 `design/` 与 `tasks/`，方案确认后用户直说开工且拆解无超预期风险时补齐 `tasks/` 顺滑进入 Run 与验收（交付后将长期产品功能升格进 `docs/repowiki/features/` 再归档）。Run 中或之后的验证不另设确认。采用或升级时对齐项目活跃指引中的冲突规则，保留有效项目约束和历史证据。

Use `docs/README.md` for project navigation. On upgrade, reconcile unique content and links from older `index.md` files without overwriting originals. Check the active plan overview and fill in the archive overview if plans have already been archived. See [directory guidance](assets/locales/en/skills/lumine-plan/references/spec-and-tasks.md).

文档从 `docs/README.md` 进入。升级时核对旧 `index.md` 的独有内容和链接，保护原件。检查进行中总览，已有归档时补齐归档总览。详见[目录维护](assets/skills/lumine-plan/references/spec-and-tasks.md)。

After first adoption, keep root `AGENTS.md` concise as a high-signal map (target ≤ 120 lines, soft cap ≤ 150 lines) and continue with `lumine-knowledge` for pure-Markdown RepoWiki pages under `docs/repowiki/` (zero trailing JSON, single `.lumine/wiki.lock.json`, optional `.lumine/wiki-navigation.json`, inline `source://path#symbol` links, offline Mermaid diagrams, `yaml lumine` views, and open-by-default `html lumine` canvases). Reader assets are shared externally from this Skill package by default (`--bundle-reader` opts into copying them), and **Lumine Reader** is managed via `./.lumine/cli wiki reader <start|stop|restart|status>`. Report installation, automated checks (`./.lumine/cli verify`), runtime verification, and human acceptance separately.

首次采用后保持根 `AGENTS.md` 为精简地图入口（建议 ≤ 120 行，复杂多仓上限 ≤ 150 行），并接续 `lumine-knowledge` 在 `docs/repowiki/` 下交付 100% 纯 Markdown 的核心模块 RepoWiki（单一 `.lumine/wiki.lock.json`、`.lumine/wiki-navigation.json`、离线 Mermaid 图解、`yaml lumine` 结构化视图与默认展开的 `html lumine` 交互画布）。`zh-CN` 项目正文文件名默认使用简洁自然的简体中文。阅读器静态资源默认从本 Skill 包外置共享（需独立携带时传 `--bundle-reader`），通过 `./.lumine/cli wiki reader <start|stop|restart|status>` 控制 **Lumine 阅读器**。收尾按安装、自动化核检（`./.lumine/cli verify`）、运行验证与人工验收分层报告。
