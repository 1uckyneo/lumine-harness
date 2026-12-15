---
id: lumine-workflow
title: Skill 体系与工作流
summary: 四个双语日常 Skill 由 Agent 根据自然对话意图自主选用，承接零散需求、一句话草案与项目内外初稿，经弹性把关完成 specs/、按需 design/、tasks/、实施验收与升格归档。
type: mechanism
status: current
locale: zh-CN
question: 四个日常 Skill 如何在用户不手动点名的前提下协同推进，同时兼顾“开工前把关”与“单对话灵活顺滑”？
pillars:
  - features
  - decisions
tags:
  - 工作流
  - 方案包
  - 四个Skill
  - 弹性把关
aliases:
  - 工作流
  - 四个Skill
  - 方案包
  - 分层验收
relations:
  - target: lumine-collaboration-guide
    kind: related
    note: 面向使用者的日常自然对话脚本与操作指南
  - target: lumine-task-check
    kind: related
    note: 无状态工作区指纹门禁与 cli verify 一键验收机制
  - target: lumine-wiki
    kind: related
    note: 交付确认后的功能升格与变更透视同步
  - target: lumine-architecture
    kind: related
    note: 规范 Skill、Runtime Core 与多仓根解析的整体分层
---

# Skill 体系与工作流

## Skill 是幕后能力分工，不是四道手工口令

用户日常开发不会每次先喊 Skill 名字或背目录路径。Lumine 把工程协作拆成四个职责正交的双语日常 Skill，由 Agent 根据对话内容和项目阶段自主读取：

- **`lumine-plan`**：承接对话框零散想法、一句话完整方案请求或项目内外已有初稿，按需用内置 `grilling` / `domain-modeling` 澄清，编写 `specs/` 规格与分阶段 `tasks/` 文件级蓝图。
- **`lumine-design`**：涉及界面与交互取舍时，在 `design/` 产出离线多页 HTML 原型、[Open Artifacts](https://github.com/openartifactsai/open-artifacts) 设计工程（`design/open-artifacts/<名称>/`）或原位前端页面，确认后把结论与相对链接写回 `specs/`。
- **`lumine-run`**：按已确认方案实施（未装 Open Artifacts 时无插件直读 `specs/` 与目录源文件接力）、执行 `./.lumine/cli verify` 与 `./.lumine/cli wiki lens`、更新 `validation/` 分层验收；只读排查绝不改代码。
- **`lumine-knowledge`**：维护 100% 纯 Markdown 的 `docs/repowiki/`、将已交付功能升格写入 `features/`、运行质量审计，启停 **Lumine 阅读器** 或导出离线版。

```mermaid
flowchart LR
  subgraph pre["开工前把关（docs/plans/<方案名称>/）"]
    U["自然对话输入\n零散规则 / 一句话 / 初稿"] --> P["lumine-plan\nspecs/ 规格与 AC"]
    P -->|涉及界面取舍| D["lumine-design\ndesign/ 原型与工程"]
    D -.->|回写设计链接| P
    P --> T["lumine-plan\ntasks/ 文件级蓝图"]
  end
  subgraph exec["实施与长期沉淀"]
    T -->|弹性把关放行| R["lumine-run\n编码与 cli verify"]
    R --> V["validation/\n四层验收与实机证据"]
    V -->|人类签收后升格| K["lumine-knowledge\nrepowiki/features/ + 归档"]
  end
```

## 自然意图路由与防误触发边界

[phase-router.ts#suggestHarnessPhases](source://skills/lumine-harness/src/harness/core/phase-router.ts#suggestHarnessPhases) 根据自然语言中英文表达给出阶段候选提示（例如“我想加个导出功能”“参考这份初稿聊聊”“先画两版原型”“方案没问题，开工吧”），但不替代人类跨阶段授权。

对于阅读器与知识库路由，系统严格要求品牌命名空间（`Lumine 阅读器`、`卢米安阅读器`、`Lumine 项目阅读器`、`RepoWiki 阅读器`、`Lumine Reader`、`docs/repowiki`），绝不因“知识库”“知识卡片”等通用业务词误触发 `lumine-knowledge`。

## 一条信息只维护一处正文

| 读者关心的问题 | 唯一权威落点 | 严禁重复维护的内容 |
| --- | --- | --- |
| 为什么做、业务规则与验收标准是什么 | `docs/plans/<方案名称>/specs/`（`README.md` 薄总览 + `<模块规格名>.md`） | 详细文件级步骤与执行日志 |
| 界面与交互最终长什么样 | `docs/plans/<方案名称>/design/`（首份设计附总览，支持 HTML 原型、Open Artifacts 工程和原位页面） | 把大段 HTML 交互稿粘贴进规格正文 |
| 分几步改哪些文件、做到哪一步 | `docs/plans/<方案名称>/tasks/`（`README.md` 目录链接 + `<任务名>.md` 蓝图与 `- [ ]`） | 在 `tasks/README.md` 重复复制复选框 |
| 实际测了什么、能否验收 | `docs/plans/<方案名称>/validation/`（`README.md` + 实机截图/日志） | 仅有“通过”字样而无命令或实机依据 |
| 当前系统实际上怎样运行 | `docs/repowiki/`（含升格后的 `features/`、架构、ADR 与指南） | 把未落地的新方案冒充系统现状 |

明确的小修、规则维护、问答与只读诊断可直接完成。需要落盘审阅的方案放在 `docs/plans/<方案名称>/`。建包时由 `lumine-plan` 登记在进行中总览，归档成功后由 `lumine-run` 更新两组目录。详见[方案总览与阅读顺序](../features/阅读器与规划闭环.md#plan-overviews)。

## 弹性把关、内置 Grilling 与四层验收

1. **三类需求输入与内置 Grilling 回写**：无论用户带着半成品业务规则直接聊、一句话要求先出完整草案，还是指向项目内外已有初稿（项目外本机绝对路径绝不写入仓库共享文档），存在关键歧义时 `lumine-plan` 均调用内置 `vendor/grilling` 与 `vendor/domain-modeling`，每轮回答原位写回 `specs/`；满足“难逆转、缺背景难懂、有真实备选”的长期决定沉淀至 `docs/repowiki/decisions/`。
2. **弹性把关**：复杂、跨模块或高风险需求默认在 `specs/`（+ 按需 `design/`）和 `tasks/` 各经人类确认一次；若用户看完方案/原型后明确授权直接开工，且拆解 `tasks/` 无超预期范围或隐藏风险，Agent 补齐 `tasks/` 蓝图落盘后即可顺滑进入 `lumine-run`。
3. **四层独立验收与先升格后归档**：`validation/README.md` 分别记录自动化（Automated）、运行/实机（Runtime）、知识同步（Knowledge）与人工验收（Human），不适用项标 `na`；`checkPlanPackages` 对未归档方案包擅自标 `human: approved` 报 `HUMAN_ACCEPTANCE_PREMATURE`。人类确认交付后，先将长期产品能力写入 `docs/repowiki/features/`，再运行 `./.lumine/cli plan archive <方案名称>` 归档。

```yaml lumine
version: 1
id: flexible-handoff-decision
title: 为什么采用“弹性把关”而不是死板三道硬停
type: decision
choice: 复杂/高风险需求在 specs/ 与 tasks/ 分别把关；方案明确且用户直说开工、拆解 tasks/ 无超预期风险时，落盘 tasks/ 后直接进入实施
rationale: 兼顾开工前防走偏与真实单会话开发体感，避免用户已拍板方案后还要机械回复一轮“确认 tasks/”才能写代码
alternatives:
  - 每次进入方案包一律强制三轮独立确认（中小型需求体感死板，诱导用户绕过框架）
  - 完全取消 tasks/ 文件蓝图（长任务换会话失去文件级进度与范围约束）
tradeoffs: 要求 Agent 在拆解 tasks/ 时主动识别隐藏风险，一旦发现超预期影响必须立即暂停上报
basis: documented
source: skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md
```

```yaml lumine
version: 1
id: workflow-v3-codemap
title: 方案包管理、自然路由与客观验收代码落点
type: codemap
items:
  - layer: 四目录方案包
    role: 扫描 docs/plans/<方案名称>/ 四目录方案包，汇总多任务文件进度并校验人工验收红线
    source: skills/lumine-harness/src/harness/core/plans-manager.ts
    symbol: listPlanPackages
  - layer: 工作流命令
    role: 提供 ./.lumine/cli version、./.lumine/cli verify 与 ./.lumine/cli plan <list|new|show|check|archive>
    source: skills/lumine-harness/src/harness/core/workflow-cli-main.ts
    symbol: runWorkflowCommand
  - layer: 自然意图路由
    role: 按中英文自然表达输出阶段候选，严守 Lumine 阅读器品牌前缀防碰撞
    source: skills/lumine-harness/src/harness/core/phase-router.ts
    symbol: suggestHarnessPhases
  - layer: 会话上下文注入
    role: 在 SessionStart 注入精简地图、自然协作原则与进行中方案包清单
    source: skills/lumine-harness/src/harness/core/session-context.ts
    symbol: buildSessionStartContext
```

## 关联源码

| 模块 | 源码入口 |
| --- | --- |
| 四个日常双语 Skill | [lumine-plan](source://skills/lumine-harness/assets/skills/lumine-plan/SKILL.md) / [lumine-design](source://skills/lumine-harness/assets/skills/lumine-design/SKILL.md) / [lumine-run](source://skills/lumine-harness/assets/skills/lumine-run/SKILL.md) / [lumine-knowledge](source://skills/lumine-harness/assets/skills/lumine-knowledge/SKILL.md) |
| 阶段交接与内置方法论 | [stage-handoff.md](source://skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md) / [grilling](source://skills/lumine-harness/assets/skills/lumine-plan/vendor/grilling/INSTRUCTIONS.md) / [domain-modeling](source://skills/lumine-harness/assets/skills/lumine-plan/vendor/domain-modeling/INSTRUCTIONS.md) |
| 方案包与工作流 CLI | [plans-manager.ts#listPlanPackages](source://skills/lumine-harness/src/harness/core/plans-manager.ts#listPlanPackages) / [workflow-cli-main.ts#runWorkflowCommand](source://skills/lumine-harness/src/harness/core/workflow-cli-main.ts#runWorkflowCommand) |
| 路由与上下文注入 | [phase-router.ts#suggestHarnessPhases](source://skills/lumine-harness/src/harness/core/phase-router.ts#suggestHarnessPhases) / [session-context.ts#buildSessionStartContext](source://skills/lumine-harness/src/harness/core/session-context.ts#buildSessionStartContext) |
