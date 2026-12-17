---
name: lumine-plan
description: 根据对话、简短需求或已有初稿规划产品和技术方案。和用户反复审阅 specs/，按需衔接设计，再拆解 tasks/，在 docs/plans/ 记录验收标准和开工范围。
---

# lumine-plan：编写规格与实施计划

编写或审阅规格、任务和验收标准时，读 `writing-guides/writing.md`。路径相对于项目根目录下 `.lumine/root.json` 指定的 `runtime` 目录，未指定时用 `.lumine`。

## 从用户的需求开始

用户无需指定 Skill 或目录。先看已有代码和 RepoWiki，区分项目现状和拟议变更。新项目没有代码或技术栈时，先写用户要完成的事和可观察的结果。用户只想讨论时，不写文件。

- 只有零散想法时，用具体场景核对规则。把能确定的内容和需要用户决定的问题分开。
- 用户直接要完整方案时，先给一版可供修改的方案，涵盖正常流程、例外、可复用的部分和关键取舍。
- 用户有初稿时，读指定的文件或附件，例如 `docs/references/报名规则.md`。找不到时，说明缺哪份资料。保留项目内外的原稿，核对冲突和遗漏。共享资料可用相对链接引用，项目外的本机绝对路径不得写入共享文档。

## 方案包结构

运行 `./.lumine/cli plan new <方案名称> --title "..."` 初始化 `docs/plans/<方案名称>/`，在 `docs/plans/README.md` 的 `## 方案目录` 下加入指向 `./<方案名称>/specs/README.md` 的链接。保留已有编排，用列表或表格登记，位置不明确时追加。

- `specs/README.md` 的 `## 规格目录` 链接到各模块规格。
- `tasks/README.md` 的 `## 任务目录` 用普通链接列出分阶段任务，复选框只写在具体任务文档中。
- `validation/README.md` 按验收项记录四层结果，同一方案包内各模块使用唯一、稳定的 AC 编号，`## 验收目录` 链接到专项报告。
- `design/` 为空时无需占位。有原型、设计工程或已登记的原位页面时，同步维护 `design/README.md` 的 `## 设计目录`。
- **不建方案包的场景**：明确的小范围修复、规则维护、纯问答或仅诊断直接处理，无需创建 `docs/plans/` 方案包。
- **中文项目命名默认简体中文**：当项目 `locale: zh-CN` 时，`<方案名称>`、`specs/<模块规格名>.md` 与 `tasks/<任务名>.md` 默认使用简洁清晰的简体中文（仅保留 `README.md` 与必要技术专有名词，如 `SSE`、`OAuth`）。
- 完整目录边界与写法规范见 [方案包与任务蓝图规范](references/spec-and-tasks.md)。

## 从规格到开工

1. 在 `specs/README.md` 概述目标、范围和这次不做的事。把场景、规则、关键技术选型和可观察的验收标准（`### AC-001：...`）写进 `specs/<模块规格名>.md`。取舍可用 `yaml lumine` 的 `decision`、`comparison`、`callout` 或 GFM Alert 表达。
2. 规格可以反复修改。遇到影响方向的分歧或用户要求检验方案时，按 [Grill 澄清](references/grill.md) 和 `vendor/grilling/` 逐项讨论。复杂的实体关系、状态变化或跨模块约束可参考 `vendor/domain-modeling/`。每轮更新原规格，指出这次改了什么、哪些问题还未定。开发前请用户确认范围、关键规则和验收标准。
3. 界面或交互需要比较时，在同一对话中使用 `lumine-design` 制作离线 HTML 原型、[Open Artifacts](https://open-artifacts.ai/zh/) 设计工程或原位页面。把确认的交互、状态和相对链接写回模块规格，如 `[报名原型](../design/报名.html)`。如果设计改变了先前的规则，请用户确认变化并更新相关验收标准。
4. 依据已确认的规格拆分 `tasks/`。按依赖顺序写出每阶段的目标、约束、`[NEW]` / `[MODIFY]` / `[DELETE]` 文件改动、`- [ ]` 复选框和分层验证计划。标明交付后哪些长期内容要更新到 RepoWiki。示例见[规格与任务写法](references/spec-and-tasks.md)。
5. 按[阶段交接原则](references/stage-handoff.md)区分“只拆任务”和“开始实施”。可用 `./.lumine/cli wiki reader start` 打开 **Lumine 阅读器**，在“项目方案”里审阅。复杂、跨模块或高风险工作通常分阶段确认。若用户审阅后已明确授权直接开工，拆完任务也没有发现额外风险，即可进入 `lumine-run`。

## 常用命令

```bash
./.lumine/cli plan list                            # 查看进行中方案包
./.lumine/cli plan new <方案名称> --title "..."     # 创建统一四目录方案包
./.lumine/cli plan show <方案名称>                  # 查看单个方案包结构、多任务文件进度与验收摘要
./.lumine/cli plan check                           # 检查设计引用、目录链接与人工验收状态
./.lumine/cli plan archive <方案名称>               # 交付并升格至 RepoWiki 后整包归档至 docs/plans/archive/
```
