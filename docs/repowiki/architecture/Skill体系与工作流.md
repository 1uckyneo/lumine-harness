---
id: lumine-workflow
title: Skill 体系与工作流
summary: 四个日常 Skill 各自负责什么，规格、设计、任务和验收结果写在哪里，哪些决定需要你确认。
type: mechanism
status: current
locale: zh-CN
question: 提出需求后，Agent 怎样选择 Skill？我怎么知道它何时会开始改代码？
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

## 四个 Skill 各自负责什么

直接描述想完成的事和当前限制，Agent 会根据请求和项目进度选择相应的 Skill。

- **`lumine-plan`** 根据对话和指定的初稿整理需求，必要时用内置的 `grilling` 和 `domain-modeling` 澄清问题。规格放在 `specs/`，分阶段的实施任务放在 `tasks/`。
- **`lumine-design`** 帮助同一个 Agent 在讨论需求时设计整站、页面或局部交互。先看已有的设计系统和组件，按需在 [Open Artifacts](https://open-artifacts.ai/zh/) 中迭代设计系统或页面，也可以用独立 HTML 或应用路由供用户试用。把设计入口链接到规格，用户确认行为变化后再更新对应规则、验收条件和已有任务。
- **`lumine-run`** 按授权范围实施，运行 `./.lumine/cli verify` 和 `./.lumine/cli wiki lens`，把结果记入方案的 `validation/` 或小修的交付说明。没有安装设计工具时，可以对照规格和共享设计文件继续开发。只要求排查时不改代码。
- **`lumine-knowledge`** 维护 `docs/repowiki/` 下的 Markdown 文档，说明产品功能、使用条件与业务规则，核对文档与源码。也负责按要求启动、停止或离线导出 **Lumine 阅读器**。

四个 Skill 按任务读取写作指引。编写说明、规格、任务或验收记录时参考 `writing-guides/writing.md`，修改界面文字时参考 `writing-guides/ui-copy.md`。这两个路径都相对于[项目的 Runtime 目录](构建分发与多仓架构.md)，默认是 `.lumine/`。视觉风格、布局与交互由项目规范和用户选用的设计工具决定。

```mermaid
flowchart TD
  subgraph pre["开工前审阅方案"]
    U["听完想法，按需分批讨论"] -->|整理方案| P["lumine-plan 修订 specs/"]
    P -->|涉及界面取舍| D["lumine-design 设计界面或交互"]
    D -.->|写回交互规则和预览链接| P
    P -->|确认规格后| T["lumine-plan 在 tasks/ 拆解任务"]
  end
  subgraph exec["实施、审查与验收"]
    T -->|获准开工| R["lumine-run 实施与基础验证"]
    R --> Review["涉及界面先审 UI，再审代码，修复并复验"]
    Review --> V["最终验证与知识同步，结果记入 validation/"]
    V -->|用户签收后| K["lumine-knowledge 核对长期知识"]
    K --> F["lumine-run 归档方案并更新目录"]
  end
```

## Agent 如何识别请求

[phase-router.ts#suggestHarnessPhases](source://skills/lumine-harness/src/harness/core/phase-router.ts#suggestHarnessPhases) 根据自然语言中英文表达给出阶段候选提示（例如“我想加个导出功能”“参考这份初稿聊聊”“先画两版原型”“方案没问题，开工吧”），但不替代人类跨阶段授权。

引用 Skill 名称或询问它的含义不代表主动调用。Agent 应结合用户实际意图选择工作阶段。

“知识库”可能指业务功能。如果要操作阅读器，请明确说“Lumine 阅读器”或“RepoWiki 阅读器”。

## 多轮讨论怎样接续

用户还在补充想法时，先听完。Agent 自行查证源码和已有资料，按问题之间的依赖分批讨论，优先解决会影响其他模块或改变验收结果的选择。用户可以随时改成逐个追问、一次列全或只谈某个主题。没回答的仍然待定，已经否决的方案不会因为换了讨论顺序就变回默认选项。

只讨论时不写文件。获准整理方案后，在原有 `specs/` 里区分已定规则、备选想法、明确否决的选项和未决问题。用户只确认其中一条，就只更新这一条及其影响范围。若旧决定被推翻，检查相关模块的验收条件、已有设计和任务，指出哪些结果需要复验，保留原版本的验证记录。

只获准写规格时，可以先建立规格目录和模块文档。完整模板里的示例复选框也会计入进度，拆解任务时要以实际工作为准。首次补验收记录时，对照当前规格和阅读器逐项核对，避免遗漏。

换会话或用户手改文档后，先重读最新文件和相关改动，保留手写内容。对话中没有写进项目的决定，需要用户提供相应上下文。具体做法见[需求澄清指引](source://skills/lumine-harness/assets/skills/lumine-plan/references/grill.md)。

## 一条信息只维护一处正文

| 读者关心的问题 | 唯一权威落点 | 严禁重复维护的内容 |
| --- | --- | --- |
| 为什么做、业务规则与验收标准是什么 | `docs/plans/<方案名称>/specs/`（`README.md` 薄总览 + `<模块规格名>.md`） | 详细文件级步骤与执行日志 |
| 界面与交互最终长什么样 | `docs/plans/<方案名称>/design/`（首份设计附总览，支持 HTML 原型、Open Artifacts 工程和原位页面） | 把大段 HTML 交互稿粘贴进规格正文 |
| 分几步改哪些文件、做到哪一步 | `docs/plans/<方案名称>/tasks/`（`README.md` 目录链接 + `<任务名>.md` 蓝图与 `- [ ]`） | 在 `tasks/README.md` 重复复制复选框 |
| 实际测了什么、能否验收 | `docs/plans/<方案名称>/validation/`（`README.md` + 实机截图/日志） | 仅有“通过”字样而无命令或实机依据 |
| 当前系统实际上怎样运行 | `docs/repowiki/`（含 `features/`、架构、ADR 与指南） | 把未落地的新方案冒充系统现状 |

明确的小修、规则维护、问答与只读诊断可直接完成。需要落盘审阅的方案放在 `docs/plans/<方案名称>/`。建包时由 `lumine-plan` 登记在进行中总览，归档成功后由 `lumine-run` 更新两组目录。详见[方案总览与阅读顺序](../features/阅读器与规划闭环.md#plan-overviews)。

## 哪些步骤需要确认

1. 需求可以来自对话，也可以来自指定的附件或文件。保留原稿，共享文档不记录项目外的本机绝对路径。开工前确认目标、范围、关键选择和验收条件。影响长期、难以撤销、有真实备选且需要背景才能理解的决定，记在 `docs/repowiki/decisions/`。
2. 复杂、跨模块或高风险需求通常分别审阅规格、必要的设计和任务。用户只要求拆任务时，列出任务后等待审阅。用户看完规格或原型并明确授权开工后，Agent 先补齐任务。没有发现新风险或范围变更时可以直接实施。
3. **审查交付结果**。连续小修可以合并送审。优先委派独立 Agent 只读复核，实施者修复并重测。涉及界面时通常先审 UI，再审代码，两项审查之间无需人工审批。不建方案的小修在交付说明中记录审查和验证结果。具体顺序、补验和受限时的处理见 [lumine-run](source://skills/lumine-harness/assets/skills/lumine-run/SKILL.md)。
4. **最终验收由用户决定**。`validation/README.md` 按项记录自动化、运行、知识同步和人工验收。不适用标 `na`，条件不足标 `unverified`。用户可手改或在对话中整批、分次逐项签收。Agent 只代录用户明确的结论，保留对应依据。开发期间按实际行为同步知识。签收覆盖本版交付范围后，按需补充长期知识并归档已有方案，无需重复验收。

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
