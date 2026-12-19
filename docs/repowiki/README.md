---
id: lumine-project-overview
title: Lumine Harness
summary: 从这里查找 Lumine 的使用指南、接入步骤、架构说明和源码维护约定。
type: overview
status: current
locale: zh-CN
question: 第一次使用 Lumine 从哪里开始？维护这个仓库时要看哪些资料？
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
  - lumine-tech-stack
  - lumine-architecture
  - lumine-adapters
  - lumine-task-check
  - lumine-anti-bloat-charter
---

# Lumine Harness

在这个仓库里，`docs/repowiki/` 记录 Lumine 现在的工作方式，`docs/plans/` 保存每次改动的方案、任务和验收记录。你可以直接读 Markdown，也可以打开 **Lumine 阅读器** 对照文档和源码。

```yaml lumine
version: 1
id: lumine-overview-metrics
title: 项目资料与工具
type: metrics
items:
  - label: 两个文档目录
    value: "repowiki + plans"
    hint: 查现状看项目知识，查具体版本的验收看项目方案
    tone: good
    source: skills/lumine-harness/src/harness/core/plans-manager.ts#listPlanPackages
  - label: 四个日常 Skill
    value: "按任务选用"
    hint: plan / design / run / knowledge，无需手动背名字
    tone: good
    source: skills/lumine-harness/src/harness/core/phase-router.ts#suggestHarnessPhases
  - label: Lumine 阅读器
    value: "3 个视图"
    hint: 项目知识 / 项目方案 / 变更透视（离线 Mermaid 图解）
    tone: good
    source: skills/lumine-harness/src/browser/reader.tsx#ReaderApp
  - label: 宿主适配
    value: "6 个适配器"
    hint: Codex / Antigravity / Qoder / Trae / OpenCode / DeepSeek
    source: skills/lumine-harness/src/harness/core/products.ts
```

<a id="capabilities"></a>
## 从这里开始

- 想修改图解、搭建开发环境或换电脑，先看[技术栈与运行环境](architecture/技术栈与运行环境.md)。
- 从零规划产品、接手已有系统或只修一个问题，都可以从[《Lumine 协作指南》](guides/Lumine协作开发指南.md)找到合适的起点。想启动阅读器、查版本或导出离线版，见[常用指令与阅读器](guides/常用指令与阅读器.md)。
- 要接入新项目或升级已有项目，先看[接入升级与迁移机制](architecture/接入升级与迁移机制.md#first-adoption)，确认迁移提案后再修改文件。
- **我想了解产品全貌与阅读器体验**：看 [阅读器与规划闭环](features/阅读器与规划闭环.md)。
- **我要维护 Lumine Harness 源码仓库**：必读 [仓库协作约定](../../AGENTS.md) 与 [架构演进与反膨胀宪章](guides/架构演进与反膨胀宪章.md)，再深入 [构建分发与多仓架构](architecture/构建分发与多仓架构.md)。

<a id="workflow-knowledge"></a>
## 从讨论需求到更新项目知识

调查现状后，根据请求和已有授权选择起点。

| 你想做什么 | Agent 接下来做什么 |
| --- | --- |
| 只讨论或排查问题 | 说明依据、结论和未知项，保留原文件 |
| 直接修一个已说清楚的问题 | 在授权范围内修改，从下图的实施与验证开始，无需另建方案 |
| 开发新功能或跨模块改造 | 按下图反复讨论规格，确认范围后开工 |

```mermaid
flowchart TD
  P["在 specs/ 修订规则和验收条件"] --> V["按需试用设计<br/>将结论写回规格"]
  V -->|确认方案| T["在 tasks/ 拆解任务"]
  T -->|获准开工| R["实施与基础验证"]
  R --> F["涉及界面先审 UI，再审代码<br/>修复并复验，核对项目知识"]
  F --> H["人工验收，可整批或逐项确认"]
  H -->|已有方案且全部签收| K["复核长期知识，按需归档方案"]
```

`specs/` 记清楚产品做成什么样，`design/` 让界面先看再做，`tasks/` 记清楚分几步改哪些文件，`validation/` 保留实测证据，`docs/repowiki/`（`features/`、`architecture/`、`decisions/`、`guides/`）按分工沉淀今天系统如何工作与为何这样选型。机制细节见 [Skill 体系与工作流](architecture/Skill体系与工作流.md) 与 [无状态验收与停止门禁](architecture/无状态验收与停止门禁.md)。

```yaml lumine
version: 1
id: lumine-overview-codemap
title: 按任务查找源码入口
type: codemap
items:
  - layer: Lumine 阅读器
    role: 项目知识、项目方案、变更透视 React 浏览器入口与受控生命周期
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
| [README.zh-CN.md](source://README.zh-CN.md) | 面向使用者的快速开始、双源安装与 v4.0.0 的 CI 迁移说明 |
| [docs/README.md](source://docs/README.md) | 本仓资料职责导航与常用命令入口 |
| [AGENTS.md](source://AGENTS.md) | Lumine Harness 源码仓库维护者协作约定 |
| [reader.tsx#ReaderApp](source://skills/lumine-harness/src/browser/reader.tsx#ReaderApp) | Lumine 阅读器主界面入口 |
| [reader-daemon.ts#manageWikiReader](source://skills/lumine-harness/src/harness/wiki/reader-daemon.ts#manageWikiReader) | Lumine 阅读器受控启停与端口冲突避让 |
| [navigation.ts](source://skills/lumine-harness/src/harness/wiki/navigation.ts) | RepoWiki 导航编排解析（`.lumine/wiki-navigation.json`） |
