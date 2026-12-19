# Lumine Harness

[English](README.md) | 简体中文 | **当前版本 v4.1.0** | [![skills.sh](https://skills.sh/b/1uckyneo/lumine-harness)](https://skills.sh/1uckyneo/lumine-harness)

Lumine Harness 是**面向人和编程 Agent 的项目级工程协作框架**，解决 AI 编码提速后，**开工前需求与架构难对齐、改完代码难快速审查影响面、项目知识与决策难以随代码沉淀**的问题。

无论你使用 Codex、Antigravity、Trae、Qoder、OpenCode 还是 DeepSeek Harness，Lumine 都会把开工前的方案与原型、分阶段任务蓝图和客观验证门禁留在仓库里。项目现状和重要决策用纯 Markdown 写进 RepoWiki。换个会话或换人接手，也能查到当初为什么这样做、现在做到了哪一步。

配套的 **Lumine 阅读器**（也称 RepoWiki 阅读器）提供「项目知识」「项目方案」「变更透视」三个视图，无需另装依赖，支持本地使用和离线阅读。

**聊清方案（`specs/`） → 按需试用原型（`design/`） → 拆解任务（`tasks/`） → 实施与审查 → 验证并更新 RepoWiki → 人工验收后归档**

[开始使用](#开始使用) | [如何与 Agent 协作](#如何与-agent-协作) | [文档结构与 Skill 分工](#项目文档结构与-skill-分工) | [Lumine 阅读器](#lumine-阅读器) | [版本与升级](#版本与升级) | [协作指南](docs/repowiki/guides/Lumine协作开发指南.md)

## 开始使用

运行 Lumine 需要 **Node.js 22.18.0 或更新的正式版本**。如果项目使用其他版本，可以用 `LUMINE_NODE` 为 Lumine 的 CLI 和外部 Hook 单独指定 Node 可执行文件的绝对路径。[运行环境说明](docs/adapter-compatibility.zh-CN.md#运行环境)

### 1. 在终端安装

下面两条命令任选一条。保留 `--skill lumine-harness`，只安装 `lumine-harness` 这一个全局 Skill，不会改动项目文件。安装工具可能列出另外四个日常 Skill，接入项目时会自动生成它们，无需全局安装。

**从 GitHub 安装（skills.sh）**

```bash
npx skills add 1uckyneo/lumine-harness --skill lumine-harness -g
```

**从 Gitee 安装（中国大陆推荐，无需访问 GitHub）**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git --skill lumine-harness -g
```

### 2. 在项目中接入 Lumine

新项目可以直接打开空目录。已有项目请用 Agent 打开仓库根目录。如果前后端分属多个仓库，打开它们的共同父目录即可。这个目录本身可以不是 Git 仓库。

在 Agent 的对话框里发送下面这段话。

> 请用 lumine-harness 检查这个项目，用中文写文档。先给我看迁移提案，列出要新增、替换、保留和备份的文件，告诉我怎么恢复。等我确认再改。

Agent 会先检查项目，给出迁移提案（Migration Proposal）。请核对文档语言、要接入的编程工具及其适配器（Adapter），看看现有规范如何保留、哪些文件有冲突、还有哪些设置需要手动完成。

如果项目已有测试或构建命令，Agent 会建议将合适的命令加入 `verify.commands`。检测到前端、后端或 Worker 等本地服务时，还可以按需生成管理服务的 `dev-servers` Skill。

**你确认提案后，Agent 才会修改项目文件。** 接入工具按项目语言在 `.agents/skills/` 下生成 `lumine-plan`、`lumine-design`、`lumine-run` 和 `lumine-knowledge`。这四个 Skill 随项目升级，团队成员可以共用同一版。

接入后，从 `docs/README.md` 就能找到项目知识和方案。Agent 也会把项目所用语言的《Lumine 协作指南》放进 RepoWiki。第一次使用时，可以先从指南了解四个 Skill 的分工、哪些文档可以自己改，以及如何用阅读器检查成果。[了解接入、升级与恢复机制](docs/repowiki/architecture/接入升级与迁移机制.md)

## 如何与 Agent 协作

接入后，你可以在同一个对话里从讨论需求一直聊到验收。**不用记目录、命令或 Skill 名称。** 直接说明想做什么、这次希望做到哪一步。Agent 会根据你的要求和项目进度选择 Skill。如果只想先聊聊，Agent 不会写文件。

### 1. 从手头的想法和资料开始

**有一连串想法，还没想好第一版做什么**

> 我想做个旅行手账，出门没网也能记，回来再同步。还想和同伴一起写、选几页分享给朋友。我会分几条发，等我说完再一起梳理。先讨论，不建文件。

Agent 会等你说完，梳理哪些想法互相影响，再分批讨论。比如，能不能让几个人离线编辑同一页，会影响同步时怎么处理冲突。你可以先定第一版支持谁编辑，稍后再谈分享方式。

**已经想好了一部分规则**

> 我想给订单列表加个导出 Excel 的功能。普通成员只能导出自己的订单，主管能导出本部门的。超过 1 万行怎么办，我还没想好。你先看看现有代码，帮我把方案补全，拿不准的地方问我。

Agent 会对照已有代码和项目资料，查清当前的权限规则，列出还需要你决定的问题。

**只有一句话的需求，想先看完整草案**

> 我想加个操作日志审计功能，请结合项目现状先写一版完整方案，细节我们再一起讨论。

Agent 会先了解现有架构和可复用的功能，写出主要使用场景、异常情况和可选的实现方式。新项目还没写代码、没定技术栈时，可以先讨论谁会用这个功能、要完成什么、怎样验收。

**已经有初稿或会议纪要**

> 请读一下 `docs/references/审批流初稿.md` 和我上传的《审批规则讨论纪要.md》，对照现有实现，列出相互矛盾或遗漏的地方。先别改原稿。

把示例中的路径和附件名换成你的实际资料，也可以指定仓库外的本机文件。Agent 会保留原稿，等你要求整理方案时再把确认后的规则写进规格。项目外的本机绝对路径不会写进共享文档。

### 2. 讨论和修改规格

回到订单导出的例子。假设一名主管同时管理两个部门，他能一次导出两个部门的订单吗？Lumine 内置的[需求澄清方法（grilling）](skills/lumine-harness/assets/skills/lumine-plan/references/grill.md)会引导 Agent 优先讨论影响范围和验收结果的选择，说明不同做法的影响。你可以随时说“先谈权限”“一次列出所有待定问题”或“接下来一次问一个”。

> 先定一条，每次只能导出一个部门的订单，由主管自己选。条数上限先放一放。把这条写进规格，先别开发。

这时，条数上限仍然待定。下一轮可以接着说。

> 正好 1 万行可以导出，多一行就提示缩小筛选范围，别只导出前 1 万行。把这两种情况都写进规格，列出验收条件。

规格可以改很多轮。你也可以直接改 `specs/` 里的文档，让 Agent 重读后继续。决定有变时，Agent 会对照新规则检查相关模块的规格、验收条件、已有原型和任务。**确认一条规则只对这一条生效。** 开发前，请确认最新版的范围、关键规则、技术选择和验收条件，并说明何时开工。

### 3. 有界面或交互要比较时，先试用原型

> 请帮我设计订单导出流程，做两版能点的原型。一版在列表里直接导出，另一版先让主管确认部门和条数。我想试试选错部门、没有数据和超过上限时怎么办。

Agent 可以制作离线多页 HTML 原型，也可以用 [Open Artifacts](https://open-artifacts.ai/zh/) 创建设计工程。已有前端的项目还可以做**原位设计**，直接在项目里试用页面。

> 用项目现有的组件和主题搭一个导出页面，先用模拟数据，暂时别接接口。

在 Lumine 阅读器的「项目方案」中打开「设计预览」，就能试用原型。确认交互后，Agent 会把操作规则、页面状态和预览链接写回 `specs/`。如果试用时改了主意，相关的验收条件也会一起更新。

### 4. 拆解任务，决定什么时候开工

复杂、跨模块或风险较高的改动，通常要分别审阅规格、必要的设计和任务。你可以根据进度选择下一步。

| 你可以这样说 | Agent 会怎么做 |
| --- | --- |
| “规格确认了。先列出要改哪些文件、分几步做、每步怎么验证，等我看完再开工。” | 在 `tasks/` 里按依赖顺序拆分任务，列出文件改动和检查方法，等你审阅。 |
| “把权限校验和测试放在第一步，导出页面放到后面。” | 调整任务顺序和依赖，让你复核修改后的清单。 |
| “方案和原型我都看过了，按这版直接开工。” | 先补齐任务清单。没有发现额外风险就继续实施。需要扩大范围或出现新风险时，先与你确认。 |

### 5. 审查改动，核对结果，验收后归档

涉及界面的改动，先审界面，修复并复验后再审代码。比如订单导出功能，先用主管账号切换部门，核对页面上的部门和导出条数。审查代码时，再沿导出请求检查服务端是否校验权限，确保即使有人修改请求参数，也只能导出授权范围内的订单。

两项审查都优先委派未参与实施的 Agent 只读复核，由实施 Agent 修复问题。条件不允许时，Agent 会说明哪些部分由自己复核、哪些还没实测。**两次审查之间无需你审批。**

<details>
<summary>查看交付前的审查、修复与复验流程图</summary>

```mermaid
flowchart TD
    A[完成实施与基础验证] --> B{是否影响界面}
    B -->|是| C[审查实际界面]
    C --> D{界面有问题吗}
    D -->|有| E[修复并复验受影响的界面]
    E --> D
    D -->|无| F[审查代码]
    B -->|否| F
    F --> G{代码有问题吗}
    G -->|有| H[修复并重测]
    H --> I{修复是否影响界面}
    I -->|是| J[复验界面并解决发现的问题]
    I -->|否| K[补审本轮代码差异]
    J --> K
    K --> G
    G -->|无| L[最终验证与知识同步]
    L --> M[由你逐项或整体验收]
```

</details>

Agent 用「变更透视」核对受影响的文档，更新需要长期保留的项目知识，并在 `validation/` 中分别记录自动化检查、实际运行、知识同步和人工验收的结果，附上测试报告或截图。最后一次改动完成后，Agent 会运行 `./.lumine/cli verify` 再交付。

> 主管切换部门后，导出文件里还有上一个部门的订单吗？请把自动化测试覆盖的情况、实际导出过的文件和还要我验证的地方分开列出来。

**由你决定是否验收。** 可以一次签收，也可以分几轮告诉 Agent。

> 部门切换和导出权限我都验过了，这两项通过。超过 1 万行的情况我还没测。

Agent 只代录你明确确认的条目，保留其他项和实际测试结果。你也可以直接编辑 `validation/README.md`。手动签收时，在对应行把人工验收改为 `approved`，并在同一行的证据栏写明确认内容，例如“用户已签收，切换部门后只导出当前部门的订单”。只改状态而缺少签收依据时，`./.lumine/cli plan check` 会报错。

> 导出结果我核对过了，验收通过。请同步项目知识，再把方案归档。

逐项签收已覆盖全部交付内容时，无需再签一次。归档前，Agent 会按内容核对 RepoWiki。功能和业务规则写入 `features/`，架构与数据流写入 `architecture/`，重要决策写入 `decisions/`，操作指南写入 `guides/`。确认没有未解决的拒绝或冲突后，再把方案移到 `docs/plans/archive/`。

### 6. 日常小修、问题排查与跨会话接续

明确的小修、问答和只读排查无需新建方案。小修的审查与验证结果直接写在交付说明里。换个会话，Agent 可以重读最新规格、任务和代码改动，接着处理未决问题。只在对话里讨论过的内容，请一并发给新会话。

| 想做的事 | 可以直接这样说 |
| --- | --- |
| 接手已有系统 | 从列表页点“导出”开始，沿着请求查到服务端，告诉我权限在哪儿检查。 |
| 只查原因 | 登录接口返回 500。帮我查原因，给出源码依据，先别改代码。 |
| 评估重构 | 这里有三处类似的筛选逻辑。先比较行为差异和测试覆盖，再建议哪些可以合并。 |
| 改一处文案 | 把“导出”按钮改成“导出报表”，其他地方保持原样，改完跑一下测试。 |
| 继续上次的任务 | 上次说的订单按部门导出，接着做吧。先告诉我做到哪一步了，还有什么没解决。 |

### 完整案例与真实项目资料

[《Lumine 协作指南》](skills/lumine-harness/references/collaboration-guide.md)用两个案例演示如何从零规划离线旅行手账，以及如何给已有库存系统增加跨仓调拨。可以对照每轮对话，看看一个决定改变了哪些规格、原型、任务和验收条件。想了解哪些步骤需要确认，可查看[阶段交接指南](skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md)。

- **v4 升级与验证实践**。从[升级方案](docs/plans/四版升级与验证/specs/README.md)到 [22 项实施任务](docs/plans/四版升级与验证/tasks/01-升级与验证实施任务.md)，可以看到一次大版本升级怎样拆解。[分层验收记录](docs/plans/四版升级与验证/validation/README.md)展示了独立 UI 与代码审查、修复复验，以及如何区分技术验证和人工签收。
- **v3 阅读器的完整历史案例**。按交付顺序查看[方案总览](docs/plans/archive/lumine-workbench-v3/specs/README.md)、[阅读器原型](docs/plans/archive/lumine-workbench-v3/design/01-workbench-overview.html)、[变更透视原型](docs/plans/archive/lumine-workbench-v3/design/02-change-lens-drawer.html)、[分阶段任务](docs/plans/archive/lumine-workbench-v3/tasks/01-阅读器与减重任务.md)和[验收记录与实机截图](docs/plans/archive/lumine-workbench-v3/validation/README.md)。这些材料保留了当时的设计。现行功能见[阅读器与规划闭环](docs/repowiki/features/阅读器与规划闭环.md)。

## 项目文档结构与 Skill 分工

从 `docs/README.md` 可以找到项目知识、进行中的方案、归档方案和共享参考资料。想先看看实际的文档，可以浏览 [Lumine Harness 自己的 RepoWiki](docs/repowiki/README.md)。

```text
docs/
├── README.md                 # 项目资料总入口
├── references/               # 可选。创建后用 README.md 说明资料来源、用途和访问限制
├── repowiki/                 # 用纯 Markdown 记录项目现状
│   ├── README.md             # 项目总览、系统架构图与阅读指引
│   ├── features/             # 已交付的产品功能和业务规则
│   ├── architecture/         # 系统架构、模块关系和数据流
│   ├── decisions/            # 关键技术选型与架构决策（ADR）
│   └── guides/               # 开发、协作、运维和工程规范
└── plans/                    # 每个方案单独建一个目录
    ├── README.md             # 进行中方案的总览
    ├── <方案名称>/
    │   ├── specs/            # README.md 为规格总览，链接到各模块规格
    │   ├── design/           # 首次交付设计时添加 README.md，链接原型、设计工程或原位页面
    │   ├── tasks/            # README.md 列出任务文档，复选框写在具体任务中
    │   └── validation/       # README.md 汇总分层验收结果，附专项报告、截图或日志
    └── archive/              # 归档方案，首次归档成功时添加 README.md
```

中文项目（`zh-CN`）中新建的 RepoWiki 文档默认用简体中文命名，保留 `README.md` 和必要的技术专名。

Agent 会按任务选用以下四个日常 Skill。

| 你在做什么 | Skill | Agent 负责什么 |
| --- | --- | --- |
| 讨论需求、拆解任务 | `lumine-plan` | 澄清需求，梳理业务对象和关系，在 `specs/` 写规格，在 `tasks/` 按阶段拆解任务。 |
| 设计页面、比较交互 | `lumine-design` | 在 `design/` 中提供 HTML 原型、Open Artifacts 工程或原位页面的预览入口，将确认的交互写回规格。 |
| 开发、排查、审查与验收 | `lumine-run` | 按授权范围实施或排查，组织 UI 和代码审查，修复并复验，运行 `./.lumine/cli verify`，分层记录结果和你的验收决定。 |
| 查阅和维护项目知识 | `lumine-knowledge` | 维护 `docs/repowiki/`，更新已交付的功能说明，查看变更影响，启停或导出阅读器。 |

如果需要启停本地服务，接入时还可以让 Agent 为项目生成 `dev-servers`。没有本地服务的项目会跳过这一步。[查看 Skill 分工与工作流](docs/repowiki/architecture/Skill体系与工作流.md)

## Lumine 阅读器

对 Agent 说“启动 Lumine 阅读器”，或在项目根目录运行以下命令，打开终端显示的本地地址。

```bash
./.lumine/cli wiki reader start
```

把 `start` 换成 `status`、`restart` 或 `stop`，可以查看状态、重启或停止阅读器。想在前台运行，可用 `./.lumine/cli wiki serve`。阅读器静态资源默认由已安装的 Skill 共享，无需复制到每个业务仓库。

### 项目知识

在 RepoWiki 中搜索文档、看架构图、对照源码。点击 `source://path#symbol` 链接可以在侧边栏直接查看对应代码。文件和符号的指纹统一保存在 `.lumine/wiki.lock.json`。运行 `./.lumine/cli wiki audit` 可以检查文档覆盖范围、链接和源码引用。

- **Mermaid 图解**支持离线查看。流程图优先用直线和直角折线，给分组标题留出空间。分支或回路用曲线更清楚时也可以调整。放大图解后可以逐步高亮节点。
- **内置结构化组件**用 `yaml lumine` 编写，适合代码地图、决策卡等常见内容。
- **自定义交互演示**用 `html lumine` 嵌入，画布默认展开。普通 `yaml` 和 `html` 代码块只展示源码。已有文档中的 `lumine-view` 和 `lumine-html` 仍可正常显示。

### 项目方案

选择「进行中」或「已归档」后，先看本组的「总览」。左侧卡片只显示方案名称和状态。打开具体方案或直接访问方案链接时，左侧列表隐藏，详情占用整行。点「返回总览」就能回到原来的分组。

「规格」「设计预览」「任务」「分层验收」各有自己的入口。有 `README.md` 时，先展示对应的总览。你可以从规格直达原型，全屏查看后返回原处。任务页汇总进度，验收页展示验证记录和实机截图。

要调整阅读顺序，在对应 `README.md` 的目录小节中按顺序列出相对链接即可。进行中和已归档的方案都用 `## 方案目录`。方案内部则用 `## 规格目录`、`## 设计目录`、`## 任务目录` 和 `## 验收目录`。

链接可以写在列表或表格里。其他章节可以自由编写，不影响排序。未列出的内容仍可打开。`./.lumine/cli plan check` 会提示重复、失效或超出当前目录范围的链接。仅有这类提醒时，检查仍会通过。

### 变更透视

可以查看未提交的改动，或回看最近 1 次或 5 次 Git 提交。「上次拉取更新」在 `ORIG_HEAD` 存在且与 `HEAD` 不同时可用，实际比较 `ORIG_HEAD..HEAD`。其他 Git 操作也可能更新 `ORIG_HEAD`，复核前请核对提交范围。阅读器会列出发生变化的导出符号（如函数和类型），以及需要复核的 RepoWiki 页面。

### 离线阅读与导出

对 Agent 说“导出离线版 Lumine 阅读器”或“导出离线版 RepoWiki 阅读器”，默认会在下载目录下生成一个新文件夹。也可以在阅读器右上角点击「导出离线版」，下载 ZIP 并完整解压。**保留整个文件夹，双击 `index.html` 即可阅读和搜索。** 离线阅读无需安装 Node.js 或启动服务。

> [!TIP]
> 启停和导出时请说出“Lumine 阅读器”“卢米安阅读器”或“RepoWiki 阅读器”，以免和业务项目里的“知识库”混淆。

也可以从终端导出到新目录。**默认包含文档所引用的可读源码。** 分享前请检查导出内容，想排除这些源码可加 `--no-sources`。

```bash
./.lumine/cli wiki export --offline --out reader-offline
```

如果要通过 HTTP 托管静态站点，运行 `./.lumine/cli wiki export --out dist`。[更多阅读器操作](docs/repowiki/guides/常用指令与阅读器.md)

分享前请核对导出目录里的 `export-files.json`，确认包含哪些页面、源码片段和附件。阅读器可见的 Markdown 和 HTML 即使被 Git 忽略也可能随包导出。源码片段仍遵循隐私排除和 Git 忽略规则，可加 `--no-sources` 省略。

## 版本与升级

### 查看版本，更新全局 Skill

从 v3.8.0 起，在项目根目录运行 `./.lumine/cli version`，可以查看项目使用的版本和本机检测到的全局 Skill 版本。加 `--json` 可供脚本读取。命令只读本地文件，不联网查询最新版。旧项目如果还没有这个命令，可以查看 `.lumine/root.json` 的 `distributionVersion`。

按原安装来源选择一条命令，更新全局 Skill。

**GitHub**

```bash
npx skills update lumine-harness -g -y
```

**Gitee（直接重新安装，无需访问 GitHub API）**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git --skill lumine-harness -g -y
```

### 升级已有项目

**更新全局 Skill 后，已有项目仍需分别升级。** 请在每个项目中让 Agent 检查版本，给出升级提案。升级会保留已有的 RepoWiki 和恢复记录。遇到与新版冲突的人工修改，先保留原稿，核对差异和备份清单，确认处理方式后再应用。升级后重新查询版本。

接入工具会更新受管的项目 Skill 和写作指引。RepoWiki 里的《Lumine 协作指南》由 Agent 单独对照新版合并，保留人工修订。升级后从 `docs/README.md` 打开指南，核对目录和链接。

如果阅读器正在运行，请执行 `./.lumine/cli wiki reader restart` 并刷新页面。离线版保留导出时的内容与布局，升级后请重新导出到新目录。

### 跨版本迁移注意事项

**从 v3 升到 v4 时请检查 CI。** 通用占位词命中改为提示。过去仅靠这类命中返回非零退出码的流水线，升级后可能放行。升级工具保留原有 CI 配置。

- 直接运行 `check taste <路径>` 时，请把项目要求的 lint 或测试作为独立的 CI 步骤。该命令不执行 `verify.commands`，检查目标无法读取时仍会失败。
- 使用 `verify` 时，把硬性规则放进 `verify.commands`。项目命令失败仍会导致验证失败。使用 `--skip-commands` 后，已配置的命令标为 `skipped`，本次结果不能作为完整验证凭据。

**从 v3.9.0 以前的版本升级时，还要检查文档入口。** 请让 Agent 逐个核对 `docs/` 下的目录。阅读器只认 `README.md`，会忽略 `index.md` 及其中的任务和验收记录。请保留原稿和站点首页，把独有内容合入对应的 `README.md`，修复链接并补齐方案总览。

## 支持的 Agent 与兼容性

Codex、Antigravity、Trae、Qoder、OpenCode 和 DeepSeek Harness 共用一套项目规则和四个日常 Skill。不同工具的自动化能力有所差异。

- **Trae** 需要先启用项目指令、共享 Skill 和 Hook。
- **OpenCode** 无法在 Agent 停止前拦截未完成的任务，需要继续时由你发起下一轮。
- **DeepSeek Harness** 目前为开发预览，需要另行授权并安装插件。

宿主实际触发 Hook 时，Lumine 会自动记录运行情况。查看接入报告时，请分清哪些配置已经写入、哪些静态检查已通过、哪些功能在当前工具里实际运行过。[查看各工具的设置方法与兼容性限制](docs/adapter-compatibility.zh-CN.md)

[更新记录](CHANGELOG.md) | [项目资料导航](docs/README.md) | [维护者约定](AGENTS.md) | [架构演进与反膨胀宪章](docs/repowiki/guides/架构演进与反膨胀宪章.md) | [MIT 许可证](LICENSE)

Lumine 中文写作“[卢米安](https://www.zhihu.com/people/thrulife2gether)”。
