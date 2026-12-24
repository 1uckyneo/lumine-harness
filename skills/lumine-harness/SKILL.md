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

During setup and upgrades, follow the [English guide](references/en/collaboration-guide.md) delivery instructions in the adoption reference. Preserve existing project rules and local edits. [Open Artifacts](https://open-artifacts.ai/) is optional. Check the official host documentation if asked, and obtain permission before installing plugins.

接入和升级时，按采用说明将[《Lumine 协作指南》](references/collaboration-guide.md)提供给项目，保留现有约定和人工补充。[Open Artifacts](https://open-artifacts.ai/zh/) 可选。用户询问兼容性时查阅官网，未经许可不安装插件。

Read only the language-specific references needed for the task. Inspect the actual target; do not copy an unrelated project's workflow. For installation and maintenance, reuse authorization for the same concrete scope; it does not bypass the product-stage confirmations installed in the project. Preserve project edits and constraints. Creating a proposal is not authorization to change external systems or publish.

按当前语言读取所需参考，检查实际目标，不从其他业务工程复制规则。安装维护可沿用同一具体范围的授权，但不能据此跳过项目产品流程中的阶段确认；保留项目修改和约束。提案不产生外部系统操作或发布授权。

Everyday project work uses the installed `lumine-plan`, `lumine-run`, `lumine-knowledge`, and `lumine-design` Skills. Checks are Runtime tools. After checking `inspect` hints against actual entry points and confirming a need for local dev services (web/api/worker), optionally offer to generate a tailored project `.agents/skills/dev-servers/` Skill following [dev-servers recipe](references/dev-servers-recipe.md) ([English](references/en/dev-servers-recipe.md)). This entry owns initialization and maintenance, not another mandatory daily phase.

日常工作使用项目内四个 Skill：`lumine-plan`、`lumine-run`、`lumine-knowledge`、`lumine-design`。检查由 Runtime 提供；结合 `inspect` 线索与实际启动入口核实本地开发服务需求后，可向用户提议按[服务启停扩展配方](references/dev-servers-recipe.md)生成项目专属 `.agents/skills/dev-servers/` Skill。本入口只负责初始化与维护。

Follow the [stage handoff guidance](assets/locales/en/skills/lumine-plan/references/stage-handoff.md). Confirm scope and acceptance criteria before implementation. Record approved design decisions in specs and plan tasks before coding. Run verification within the approved scope. Update verified knowledge during implementation. After full acceptance, add any remaining durable knowledge before archiving.

按[阶段交接指导](assets/skills/lumine-plan/references/stage-handoff.md)推进。开发前让用户核对范围和验收条件，将确认的设计写回规格，拆好任务再开工。已授权范围内的验证无需另行确认。实施中同步已核实的项目知识。全部签收后按需补充长期知识，再归档方案。

Use `docs/README.md` for project navigation. On upgrade, reconcile unique content and links from older `index.md` files without overwriting originals. Check the active plan overview and fill in the archive overview if plans have already been archived. See [directory guidance](assets/locales/en/skills/lumine-plan/references/spec-and-tasks.md).

文档从 `docs/README.md` 进入。升级时核对旧 `index.md` 的独有内容和链接，保护原件。检查进行中总览，已有归档时补齐归档总览。详见[目录维护](assets/skills/lumine-plan/references/spec-and-tasks.md)。

After first adoption, keep root `AGENTS.md` concise as a high-signal map (target ≤ 120 lines, soft cap ≤ 150 lines) and continue with `lumine-knowledge` for pure-Markdown RepoWiki pages under `docs/repowiki/` (zero trailing JSON, single `.lumine/wiki.lock.json`, optional `.lumine/wiki-navigation.json`, inline `source://path#symbol` links, offline Mermaid diagrams, `yaml lumine` views, and open-by-default `html lumine` canvases). Commit the managed `.lumine/wiki-reader/` with the project (Windows start command `node .lumine/wiki.mjs reader start`), and **Lumine Reader** is managed via `./.lumine/cli wiki reader <start|stop|restart|status>`. Report installation, automated checks (`./.lumine/cli verify`), runtime verification, and human acceptance separately.

首次采用后保持根 `AGENTS.md` 为精简地图入口（建议 ≤ 120 行，复杂多仓上限 ≤ 150 行），并接续 `lumine-knowledge` 在 `docs/repowiki/` 下交付 100% 纯 Markdown 的核心模块 RepoWiki（单一 `.lumine/wiki.lock.json`、`.lumine/wiki-navigation.json`、离线 Mermaid 图解、`yaml lumine` 结构化视图与默认展开的 `html lumine` 交互画布）。`zh-CN` 项目正文文件名默认使用简洁自然的简体中文。将 `.lumine/wiki-reader/` 受管资源随项目一起提交（Windows 可用 `node .lumine/wiki.mjs reader start`），通过 `./.lumine/cli wiki reader <start|stop|restart|status>` 控制 **Lumine 阅读器**。收尾按安装、自动化核检（`./.lumine/cli verify`）、运行验证与人工验收分层报告。
