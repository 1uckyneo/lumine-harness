---
id: lumine-project-overview
title: Lumine Harness
summary: 面向人和编程 Agent 的项目级工程协作框架：日常用自然语言推进功能，由 Agent 自主按阶段选 Skill 并沉淀纯 Markdown 知识与开工方案包，配合离线 Lumine 阅读器随时查证。
type: overview
status: current
locale: zh-CN
question: Lumine Harness 解决什么问题？改造后的项目日常怎么用，以及本仓的架构资料从哪篇开始看？
pillars:
  - overview
aliases:
  - 卢米安
  - 项目协作
  - 功能知识
  - wiki home
relations:
  - lumine-collaboration-guide
  - lumine-command-guide
  - lumine-adoption
  - lumine-workbench-and-planning-loop
  - lumine-workflow
  - lumine-wiki
  - lumine-architecture
  - lumine-adapters
  - lumine-task-check
  - lumine-anti-bloat-charter
---

# Lumine Harness

AI 编码越来越快，但开工前需求与架构难对齐、改完代码难快速审查影响面、项目知识与决策难以随代码沉淀——Lumine Harness 把**项目现状知识（`docs/repowiki/`）**、**开工前方案与原型（`docs/plans/`）**以及**客观验证闭环（`./.lumine/cli verify`）**留在仓库里，并配套一套零依赖、本地离线的 **RepoWiki 阅读器**（本地也称 **Lumine 阅读器**）。

```yaml lumine
version: 1
id: lumine-overview-metrics
title: 核心协作边界速览
type: metrics
items:
  - label: 两个文档目录
    value: "repowiki + plans"
    hint: 现状真源与开工方案包彻底分离，零机器尾注
    tone: good
    source: skills/lumine-harness/src/harness/core/plans-manager.ts#listPlanPackages
  - label: 四个幕后 Skill
    value: "自然对话自动选"
    hint: plan / design / run / knowledge，无需手动背名字
    tone: good
    source: skills/lumine-harness/src/harness/core/phase-router.ts#suggestHarnessPhases
  - label: Lumine 阅读器
    value: "3 核心视图"
    hint: 项目知识 / 方案与计划 / 变更透视（离线 Mermaid 图解）
    tone: good
    source: skills/lumine-harness/src/browser/reader.tsx#ReaderApp
  - label: 支持宿主
    value: "6 大产品"
    hint: Codex / Antigravity / Qoder / Trae / OpenCode / DeepSeek
    source: skills/lumine-harness/src/harness/core/products.ts
```

<a id="capabilities"></a>
## 第一次来，按你的目标直接进入

- **我想知道项目改造完之后，平时在 Agent 里怎么用**：先读 [Lumine 协作开发指南](guides/Lumine协作开发指南.md)（3 种真实提需求起手式、单对话顺滑推进、弹性把关与小修/排查），再看 [常用表达与 Lumine 阅读器](guides/常用指令与阅读器.md)。
- **我准备把 Lumine 接入自己的业务项目（或升级已有项目）**：直接看 [接入升级与迁移机制](architecture/接入升级与迁移机制.md#first-adoption)，照着第一句话先生成迁移提案，确认后再落地。
- **我想了解产品全貌与阅读器体验**：看 [阅读器与规划闭环](features/阅读器与规划闭环.md)。
- **我要维护 Lumine Harness 源码仓库**：必读 [仓库协作约定](../../AGENTS.md) 与 [架构演进与反膨胀宪章](guides/架构演进与反膨胀宪章.md)，再深入 [构建分发与多仓架构](architecture/构建分发与多仓架构.md)。

<a id="workflow-knowledge"></a>
## 一项功能怎样从想法沉淀为长期知识

```mermaid
flowchart LR
  U["自然对话提需求\n想法 / 一句话 / 已有初稿"] --> S["specs/ 澄清与规格\n按需 Grill 追问"]
  S --> D{"需要页面原型吗"}
  D -->|需要| V["design/ 原型预览\n确认后回写 specs/"]
  D -->|无需| T["tasks/ 改动蓝图\n弹性把关开工"]
  V --> T
  T --> R["实施与 cli verify\nvalidation/ 分层验收"]
  R --> K["升格进 repowiki/features/\n整包归档 + Change Lens"]
```

`specs/` 记清楚产品做成什么样，`design/` 让界面先看再做，`tasks/` 记清楚分几步改哪些文件，`validation/` 保留实测证据，`docs/repowiki/`（`features/`、`architecture/`、`decisions/`、`guides/`）按分工沉淀今天系统如何工作与为何这样选型。机制细节见 [Skill 体系与工作流](architecture/Skill体系与工作流.md) 与 [无状态验收与停止门禁](architecture/无状态验收与停止门禁.md)。

```yaml lumine
version: 1
id: lumine-overview-codemap
title: 核心子系统源码入口
type: codemap
items:
  - layer: Lumine 阅读器
    role: 项目知识、方案与计划、变更透视 React 浏览器入口与受控生命周期
    source: skills/lumine-harness/src/browser/reader.tsx
    symbol: ReaderApp
  - layer: RepoWiki 与变更透视
    role: 纯 Markdown 解析、单一 wiki.lock.json 符号指纹、Change Lens 与 9 类文档主题审计
    source: skills/lumine-harness/src/harness/wiki/lockfile.ts
    symbol: evaluateDocFreshness
  - layer: 规划与无状态验收
    role: 四目录方案包管理、工作区指纹门禁与 ./.lumine/cli verify 一键核检
    source: skills/lumine-harness/src/harness/core/verify-runner.ts
    symbol: runVerify
  - layer: 接入与多宿主适配
    role: 可回滚迁移提案引擎与 6 大宿主薄 Adapter 协议层
    source: skills/lumine-harness/src/scripts/harness-manager-main.ts
    symbol: createProposal
```

## 关联源码

| 文件 | 职责 |
| --- | --- |
| [README.zh-CN.md](source://README.zh-CN.md) | 面向使用者的中文快速开始、自然对话示范与双源安装入口 |
| [docs/README.md](source://docs/README.md) | 本仓资料职责导航与常用命令入口 |
| [AGENTS.md](source://AGENTS.md) | Lumine Harness 源码仓库维护者协作约定 |
| [reader.tsx#ReaderApp](source://skills/lumine-harness/src/browser/reader.tsx#ReaderApp) | Lumine 阅读器主界面入口 |
| [reader-daemon.ts#manageWikiReader](source://skills/lumine-harness/src/harness/wiki/reader-daemon.ts#manageWikiReader) | Lumine 阅读器受控启停与端口冲突避让 |
| [navigation.ts](source://skills/lumine-harness/src/harness/wiki/navigation.ts) | RepoWiki 导航编排解析（`.lumine/wiki-navigation.json`） |
