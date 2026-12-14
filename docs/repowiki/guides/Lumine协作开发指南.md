---
id: lumine-collaboration-guide
title: Lumine 协作开发指南
summary: 改造后的项目日常怎么在 Agent 里自然对话使用：3 种需求起手式、全程单会话自动选 Skill、弹性把关开工、设计交接、小修排查与换会话无缝接续。
type: guide
status: current
locale: zh-CN
question: 用 Lumine Harness 改造完项目后，平时在 Agent 对话框里到底怎么自然地提需求、做设计、推开发和验收？
pillars:
  - operations
  - features
tags:
  - Lumine
  - 使用指南
  - 自然对话
relations:
  - lumine-command-guide
  - lumine-adoption
  - lumine-workflow
  - lumine-workbench-and-planning-loop
---

# Lumine 协作开发指南

项目接入 Lumine Harness 之后，**你不需要背内部目录名（`docs/plans/`、`specs/`、`tasks/`），也不用背 CLI 命令，更不必每次在对话框里手动点名 `lumine-plan` 或 `lumine-run`**。

把 Agent 当成已经熟悉项目文档的工程师，全程就在一个对话里按你平时的习惯聊天推进——Agent 会根据你说的话和当前进度，自己判断该读哪个 Skill、该先讨论还是直接改代码、该把结果沉淀到哪个文件。

> [!TIP]
> **全流程里唯一需要记住的专属称呼**
> 只有想启停本地可视化阅读器时，请说“**启动 / 重启 / 停止 Lumine 阅读器**”（或“卢米安阅读器 / RepoWiki 阅读器”）。这样是为了避免抢占教育、内容类业务项目里自带的“知识库”业务词。除此之外，全部用日常自然语言交流即可。

## 一、刚接完项目，先试一句查证

刚完成接入时，可以先拿一个自己熟悉的功能试试水，看看 Agent 能不能结合 RepoWiki 和真实源码讲清楚：

> “带我梳理一下登录鉴权现在是怎么跑的，从请求入口走到结果，指出最关键的一条业务规则和对应源码。”

想直观浏览文档、架构图和代码高亮，直接说“启动 Lumine 阅读器”，点击文档里的源码链接即可在侧边抽屉直接核对代码。

## 二、提需求的三种真实起手式

实际开发里，需求从来不是照着模板念出来的。无论你手里是零散想法、一句话点子，还是已经写好的初稿文件，直接抛给 Agent 就行：

### 场景 A：对话框里直接写想法和部分业务规则（最常见）

往往你想清楚了核心功能和几条规则，但细节还没完全想全：

> “我想给订单列表加个按部门导出 Excel 的功能。大概规则是：普通成员只能导出自己创建的订单，部门主管可以导出整个部门的，导出字段要包含下单人和金额。不过如果一次导出超过 1 万行该怎么处理、要不要异步下载我还没想好。你先看看现有代码怎么写的，帮我补全方案，拿不准的细节问我。”

**Agent 会自动做什么**：自主读取 `lumine-plan`，先查项目现有代码和 RepoWiki 补齐现状背景；对“超大导出”“权限边界”这类影响方向的未决点，触发内置 **grilling** 分轮追问你；一边收敛一边把确定的规则写进 `docs/plans/<方案名称>/specs/`（如果你只想纯口头讨论，顺嘴说一句“先口头聊聊，别建文件”即可）。

### 场景 B：需求一句话，让 Agent 先出完整草案再讨论

当你只有一个大方向、希望 AI 先帮你把能想到的场景铺开：

> “帮我加一个后台操作日志审计功能，先结合我们项目现状写一份完整的产品方案，有哪些边界和取舍咱们一起过一遍。”

**Agent 会自动做什么**：先查清当前项目的认证体系、数据库风格与后台页面形态，主动扩充用户场景、字段记录范围、保留策略和异常态写出初版方案，再用 **grilling** 把真正需要你拍板的业务决策挑出来逐项确认。

### 场景 C：已经在别的文件里写了初步方案（项目内或项目外都行）

很多时候你已经在 `docs/references/`、`docs/草稿/`，甚至**项目目录之外的本机路径**写好了几份零散 PRD 或会议纪要：

> “我在 `docs/references/审批流初稿.md` 和 `/某个外部路径/字段补充.md` 里写了初步方案，你先都读一下。结合我们项目现在的代码，告诉我有哪些跟现有逻辑冲突的地方、漏了哪些状态，咱们一起把产品方案定下来。”

**Agent 会自动做什么**：完整读取你指定的全部源文档并核对现有代码，把冲突点、遗漏点和待决问题列出来和你讨论，最后将敲定的正式规格写进 `docs/plans/<方案名称>/specs/`。
- **原稿安全**：绝不擅自删除或覆盖你原来的草稿；
- **隐私红线**：项目内共享参考文档会保留原位并可相对链接溯源；**项目外的本机绝对路径绝不会写入仓库任何共享文件**，只沉淀消化后的产品规则与验收标准。

## 三、同一个对话里顺滑推进：原型 → 开工 → 验收

聊完需求后，不需要新开会话，也不用切换口令，顺着对话自然往下走即可：

```mermaid
flowchart LR
  A["1. 聊清产品规则\n自动落盘 specs/"] --> B{"涉及界面交互吗"}
  B -->|是| C["2. 先看页面原型\n确认后写回 specs/"]
  B -->|否| D["3. 确认开工（弹性把关）\n落盘 tasks/ 蓝图"]
  C --> D
  D --> E["4. 编码与自动核检\ncli verify + 变更透视"]
  E --> F["5. 你实机确认\n按类型升格进 RepoWiki 并归档"]
```

### 1. 涉及界面：按项目情况选一种设计预览

当页面布局或交互有多种可能，可以直接说：
- **先看独立交互原型（默认最省心）**：“这个配置页交互有点复杂，先给我画两版页面原型对比一下，包括空态和报错态。”Agent 会自动调用 `lumine-design` 在 `design/` 生成零外链的离线 HTML 原型，你在 **Lumine 阅读器**里可以铺满舞台直接交互或全屏体验。
- **用项目真实组件搭原位页面**：“直接用项目现有的组件和主题搭这个页面，先接假数据，我想先试试编辑和保存失败的效果。”确认后再接真实接口。
- **使用 Open Artifacts 多画板协作**：团队如果安装了 [Open Artifacts](https://github.com/openartifactsai/open-artifacts)，共享目录放在 `docs/plans/<方案名称>/design/open-artifacts/<名称>/`；没装插件的实现同学无需安装，直接看写回 `specs/` 的交互结论与目录源文件即可接力（细则见 [Open Artifacts 团队协作边界](../../../skills/lumine-harness/assets/skills/lumine-design/references/open-artifact.md)）。

无论选哪种，你拍板后 Agent 都会把最终交互决定和原型相对链接写回 `specs/`，以后在阅读器里读规格时点链接就能一键预览并返回。

### 2. 确认开工：弹性把关，既防走偏又不死板

Lumine 采用**弹性把关**，不强迫你每次背三段式口令：
- **复杂、跨模块或高风险需求**：建议说“方案定了，先列一下要改哪些文件、分几步做”。Agent 会把文件级改动清单（`[NEW]` / `[MODIFY]` / `[DELETE]`）和验证计划写进 `tasks/`，等你过一眼说“没问题，开工吧”再动手。
- **需求已经很清楚，想省一轮来回**：你审完方案或原型后直接说“方案没问题，直接开始做吧”。Agent 会先快速把简洁的 `tasks/` 蓝图补齐落盘便于追踪；只要拆解过程**没有发现超预期的破坏性改动或隐藏风险**，就会直接顺滑进入 `lumine-run` 编码，不再多卡一轮确认。一旦发现超预期风险，Agent 会立刻停下来向你说明。

进入已确认实施范围后，Agent 会自主完成编码、测试与文档同步，不会在常规写代码步骤上反复打断你。

### 3. 验收与收尾：AI 跑客观检查，人类做最终拍板

编码完成后，Agent 会自动运行 `./.lumine/cli verify`（核检项目健康、RepoWiki 链接与符号锚点、UI 占位符与项目测试命令）和变更透视，把测试结果和实机截图沉淀到 `validation/README.md`。

> [!IMPORTANT]
> **AI 绝不能代替你填“人工验收通过”**
> 工具检查通过只代表自动化过关，人工验收项会保持待确认状态。等你亲自测完效果，直接说“我刚试过了没问题，帮我把文档同步并归档吧”，Agent 会按内容类型将长期文档升格写进 `docs/repowiki/{features,architecture,decisions,guides}/` 并做一次结构复核，再把方案包整包归档到 `docs/plans/archive/`。

## 四、日常高频场景：小修、只查不改与换会话继续

并不是每次对话都要走完整方案包：

| 你现在想做什么 | 直接这样说就行 | Agent 会怎么处理 |
| --- | --- | --- |
| **只排查原因，不改代码** | “导出接口报 500，先帮我查原因并给源码依据，别改代码。” | 只读调查并给结论，工作区零修改，不会顺手乱改。 |
| **明确的小范围修复** | “把导出按钮文案改成‘导出报表’，顺便跑下测试。” | 不建 `docs/plans/` 方案包，直接改完跑验证汇报结果。 |
| **换个新会话接着干** | “接着做上次那个按部门导出功能，先告诉我做到哪一步了。” | 自动读取对应方案包的 `specs/`、`tasks/` 勾选进度与最近一次 `verify` 回执，无缝续上。 |
| **把阅读器带到离线环境** | “导出离线版 Lumine 阅读器。” | 在下载目录生成文件夹。复制整个文件夹，双击 `index.html` 打开。 |
| **改完代码看影响哪些文档** | “帮我看看刚才改的代码影响了哪些 RepoWiki 文档，先别改。” | 运行 `./.lumine/cli wiki lens` 把 diff 映射到变动符号和受影响页面。 |

更多自然说话对照与终端 CLI 速查，见 [常用指令与阅读器](常用指令与阅读器.md)。

## 五、阅读器状态词表速查

### 方案包阶段状态（7 项）

定义在方案包主规格 `specs/README.md` 的 Frontmatter `status:` 字段，阅读器方案卡片和详情顶部的状态胶囊悬停即可查看含义：

| Frontmatter 值 | 阅读器显示 | 含义 |
|---|---|---|
| `draft` | 草稿 | 刚建包或仍在起草、讨论中，尚未提交规格审阅（省略 `status:` 时的默认值） |
| `spec-review` | 待审规格 | `specs/` 已写完，等待人类确认需求、边界与验收标准 |
| `design-review` | 待审设计 | `design/` 设计预览已产出，等待人类确认界面与交互 |
| `tasks-ready` | 任务就绪 | `tasks/` 任务蓝图已拆好，等待确认开工 |
| `in-progress` | 实施中 | 已开工执行任务，尚未全部完成验收 |
| `verified` | 已验证 | 自动化、实机与知识同步已完成，等待人类签收并升格归档 |
| `archived` | 已归档 | 已按内容类型升格进 RepoWiki 并移入 `docs/plans/archive/` |

### 分层验收状态（6 项）

用于方案包 `validation/` 验收记录、验收矩阵卡片与正文，阅读器会自动渲染为带颜色的中文状态标签并支持悬停解释：

| 状态 | 中文 | 含义 |
|---|---|---|
| `passed` | 通过 | 已执行并留下可复现证据（命令输出、截图或日志） |
| `failed` | 失败 | 已执行但结果不符合预期，修复后需要重新验证 |
| `pending` | 待完成 | 尚未执行或尚未确认；用于人工验收时表示等待人类签收 |
| `unverified` | 未验证 | 当前环境拿不到证据（例如需要在宿主产品内跨会话观测），不等于通过 |
| `approved` | 已验收 | 人类已确认验收并留下日期或备注，只用于人工验收，AI 不得代填 |
| `na` | 不适用 | 本次变更不涉及该维度，需要写明原因 |

```lumine-view
version: 1
id: collaboration-guide-codemap
title: 协作流程对应的核心源码入口
type: codemap
items:
  - layer: 自然意图路由
    role: 识别日常自然语言阶段候选并守住 Lumine 阅读器防业务词碰撞红线
    source: skills/lumine-harness/src/harness/core/phase-router.ts
    symbol: suggestHarnessPhases
  - layer: 四目录方案包
    role: 解析 docs/plans/<方案名称>/{specs/,design/,tasks/,validation/} 进度与分层验收
    source: skills/lumine-harness/src/harness/core/plans-manager.ts
    symbol: listPlanPackages
  - layer: 一键客观验收
    role: 执行 ./.lumine/cli verify 并签发绑定当前工作区指纹的验证回执
    source: skills/lumine-harness/src/harness/core/verify-runner.ts
    symbol: runVerify
```

## 关联源码

- [lumine-plan/SKILL.md](source://skills/lumine-harness/assets/skills/lumine-plan/SKILL.md)
- [stage-handoff.md](source://skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md)
- [lumine-design/SKILL.md](source://skills/lumine-harness/assets/skills/lumine-design/SKILL.md)
- [lumine-run/SKILL.md](source://skills/lumine-harness/assets/skills/lumine-run/SKILL.md)
- [assets/root/AGENTS.md](source://skills/lumine-harness/assets/root/AGENTS.md)
