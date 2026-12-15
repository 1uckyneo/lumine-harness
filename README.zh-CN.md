# Lumine Harness

[English](README.md) | 简体中文 | **当前版本 v3.9.1** | [![skills.sh](https://skills.sh/b/1uckyneo/lumine-harness)](https://skills.sh/1uckyneo/lumine-harness)

Lumine Harness 是**面向人和编程 Agent 的项目级工程协作框架**，解决 AI 编码提速后，**开工前需求与架构难对齐、改完代码难快速审查影响面、项目知识与决策难以随代码沉淀**的问题。无论你使用 Codex、Antigravity、Trae、Qoder、OpenCode 还是 DeepSeek Harness，它都会把 100% 纯 Markdown 的 RepoWiki 项目现状、开工前方案与原型、分阶段任务蓝图和客观验证门禁留在仓库里，并配套一套零依赖、本地离线的 **Lumine 阅读器**（也称 RepoWiki 阅读器），提供「项目知识」「项目方案」「变更透视」三个视图。

**聊清方案（`specs/`） → 按需看原型（`design/` 并回写 `specs/`） → 拆任务蓝图（`tasks/`） → 实施验收并升格进 RepoWiki**

[改造后在 Agent 里怎么用](#改造后在-agent-里怎么用) | [产物落在哪里](#产物落在哪里与四个-skill-分工) | [Lumine 阅读器](#lumine-阅读器) | [开始使用](#开始使用) | [浏览协作指南](docs/repowiki/guides/Lumine协作开发指南.md)

## 改造后在 Agent 里怎么用

接入完成后，**你不需要背目录名（`docs/plans/`、`specs/`、`tasks/`），也不用记内部命令，更不必每次手动点名 Skill 名字**。全程就在一个对话里按平时开发习惯自然和 Agent 聊天，Agent 会根据你说的内容和当前阶段，自己决定该读取哪个 Skill、该把结论沉淀到哪里。

### 1. 提需求的三种真实起手式

不用套固定模板，按你手里有什么材料直接开聊就行：

- **带着想法和半成品业务规则直接聊**：
  > “我想给订单列表加个按部门导出 Excel 的功能，规则大概是普通成员只导出自己、主管导出本部门，但超过 1 万行怎么处理我还没想好。你先结合现有代码帮我补全方案，拿不准的细节问我。”
  Agent 会先读现有代码和 RepoWiki 补齐系统约束，针对关键歧义主动用内置 **grilling** 追问讨论，边收敛边把确认好的规则和待决问题沉淀进 `specs/`（如果只想先口头聊聊，直接说“先别建文件”即可）。
- **需求很简短，一句话让 Agent 先出完整草案**：
  > “帮我加一个操作日志审计功能，先结合项目现状写一份完整产品方案，边界细节咱们一起讨论确认。”
  Agent 会先摸清现有架构和复用点，主动思考完整场景、异常态和技术选型写出草案，再通过 **grilling** 把拿不准的业务取舍逐项抛给你拍板。
- **已经在别的文件里写了初步方案（项目内或项目外都行）**：
  > “我在 `docs/references/审批流初稿.md`（或你本机其他路径的几份文档）写了初步想法，你先读一下，对照我们现在的代码聊聊产品具体做成什么样、有哪些冲突和漏掉的边界。”
  Agent 会读完这些文档并对照项目现状讨论收敛，把最终规格落进 `specs/`。原稿原位保留不破坏；项目外的本机绝对路径绝不会写进仓库共享文档。

### 2. 从讨论顺滑推进到原型、开工与收尾（单会话 + 弹性把关）

- **涉及界面交互，先看原型再写代码**：说“这个设置页交互有点绕，先给我画两版页面原型对比一下”或“先用项目现有组件搭个带假数据的页面给我点一点”。Agent 会自动转入 `lumine-design` 产出离线多页 HTML 原型、[Open Artifacts](https://github.com/openartifactsai/open-artifacts) 设计工程或原位前端页面；你拍板后，Agent 会把最终交互结论和原型链接写回 `specs/`，在 **Lumine 阅读器**里点链接就能直达预览并一键返回。
- **确认开工（弹性把关，不机械卡流程）**：
  - 复杂、跨模块或高风险改动：说“方案定好了，先列一下要改哪些文件、分几步做”，Agent 会拆好文件级任务蓝图（`tasks/`）请你过一眼，确认后再动手；
  - 需求已经很明确、你看完方案或原型后直接说“没问题，按这个开始做吧”：Agent 会先把简洁的 `tasks/` 蓝图补齐落盘，只要拆解过程中没发现超预期风险，就**直接顺滑进入实施**，不再多卡一轮确认。
- **改完自动核检与收尾归档**：编码完成后，Agent 会自动运行 `./.lumine/cli verify` 和变更透视核对受影响的文档，在 `validation/` 沉淀测试与截图证据。**AI 严禁代填人工验收通过**；等你实机测完说“没问题，帮我把文档同步并归档吧”，Agent 才会把长期产品功能升格写进 `docs/repowiki/features/` 并整包归档。
- **小修、只查不改与换会话接续**：
  - 查原因不改代码：“登录接口报 500，先帮我查原因并给源码依据，别改代码。”
  - 明确小修：“把导出按钮文案改成导出报表，顺便跑下测试。”（不建方案包，直接处理）
  - 换个新会话接着做：“接着做上次那个按部门导出功能，先告诉我做到哪一步了。”

更完整的自然对话脚本与实战细节，见 [Lumine 协作开发指南](docs/repowiki/guides/Lumine协作开发指南.md) 与 [阶段交接指南](skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md)。

举个真实样例：可以查看本仓归档的 [Lumine v3 方案包总览](docs/plans/archive/lumine-workbench-v3/specs/README.md)、[两板 HTML 交互原型](docs/plans/archive/lumine-workbench-v3/design/01-workbench-overview.html)、[任务蓝图](docs/plans/archive/lumine-workbench-v3/tasks/01-阅读器与减重任务.md) 与 [分层验收及实机截图](docs/plans/archive/lumine-workbench-v3/validation/README.md)，以及已升格进知识库的 [阅读器与规划闭环](docs/repowiki/features/阅读器与规划闭环.md)。

## 产物落在哪里与四个 Skill 分工

从 `docs/README.md` 进入项目知识、方案与共享参考资料。Agent 会按任务选择日常 Skill。

```text
docs/
├── README.md                              # 文档总入口
├── references/                            # 可选，有此目录时用 README.md 说明来源、用途与访问限制
├── repowiki/                              # 100% 纯 Markdown 长期活文档（项目现状真源）
│   ├── README.md                          # 系统全景、架构总图与阅读入口
│   ├── features/                          # 已交付并升格的产品功能说明与业务规则
│   ├── architecture/                      # 系统架构、模块关系与数据流
│   ├── decisions/                         # 关键技术选型与架构决策（ADR）
│   └── guides/                            # 开发、协作、运维与规范指南（zh-CN 默认中文文件名）
└── plans/                                 # 开工前统一四目录方案包（明确小修与纯问答直接处理不建方案包）
    ├── README.md                          # 进行中分组的总览
    ├── <方案名称>/                         # 每个方案按相同结构组织
    │   ├── specs/                         # README.md 规格总览 + 各模块规格
    │   ├── design/                        # 首份设计交付时添加 README.md，链接原型、设计工程或原位页面
    │   ├── tasks/                         # README.md 链接任务文档，复选框只写在具体任务中
    │   └── validation/                    # README.md 分层验收 + 专项报告、截图或日志
    └── archive/                           # 归档方案，首次归档成功后添加 README.md
```

| 阶段 / 场景 | Agent 自动选用的 Skill | 负责内容与落盘位置 |
| --- | --- | --- |
| 聊需求与拆任务 | `lumine-plan` | 承接零散想法/一句话需求/已有初稿、Grill 澄清、领域建模、写 `specs/` 与分阶段 `tasks/` 蓝图 |
| 做页面与看原型 | `lumine-design` | 在 `design/` 产出离线多页 HTML 原型、[Open Artifacts](https://github.com/openartifactsai/open-artifacts) 设计工程或原位前端，并回写 `specs/` |
| 写代码与跑验收 | `lumine-run` | 按方案实施或做局部小修/只读排查、跑 `./.lumine/cli verify`、更新 `validation/` 分层验收 |
| 读知识与开阅读器 | `lumine-knowledge` | 维护 `docs/repowiki/`、将已交付功能升格至 `features/`、执行变更透视，启停或导出 **Lumine 阅读器** |
| 本地服务（可选） | `dev-servers` | 接入时探测到前后端/Worker 服务后，按需生成的项目专属启停技能（无服务仓不生成） |

## Lumine 阅读器

想审阅文档、方案包、原型和代码影响时，对 Agent 说“**启动 Lumine 阅读器**”，或运行 `./.lumine/cli wiki reader start`。也支持 `status | restart | stop` 和前台运行 `wiki serve`。

需要在其他电脑上离线阅读时，对 Agent 说“**导出离线版 Lumine 阅读器**”或“**导出离线版 RepoWiki 阅读器**”，它会在下载目录下生成一个新文件夹。也可以在运行中的阅读器右上角点击「导出离线版」，下载 ZIP 并完整解压。保留整个文件夹，双击 `index.html` 即可阅读和搜索，无需安装 Node.js 或启动服务。

命令行可用 `./.lumine/cli wiki export --offline --out reader-offline` 指定新目录。默认包含文档引用的可读源码，可加 `--no-sources` 排除源码内容。需要通过 HTTP 托管静态站点时，继续用 `./.lumine/cli wiki export --out dist`。

> [!TIP]
> 启停或导出时请说出“**Lumine 阅读器**”“卢米安阅读器”或“RepoWiki 阅读器”，以免与业务项目中的“知识库”功能混淆。

- **项目知识（RepoWiki）**使用纯 Markdown，支持通过 `source://path#symbol` 打开源码抽屉，符号指纹统一保存在 `.lumine/wiki.lock.json`。离线 **Mermaid** 流程图优先使用直线和直角折线，分组标题上下留白。如果分支或回路用曲线更清楚，也可以单独调整。在放大弹窗中可逐步高亮节点。运行 `wiki audit` 检查知识库质量。
  - 新文档用 `yaml lumine` 编写代码地图、决策卡等结构化视图，用 `html lumine` 嵌入默认展开的交互画布。普通 `yaml` 和 `html` 只展示源码。已有文档里的 `lumine-view` 和 `lumine-html` 仍能正常显示。
- **项目方案（Project Plans）**。选择「进行中」或「已归档」后，先看本组「总览」。左侧方案卡片只显示标题和状态。打开方案或直接访问方案链接时，左侧列表隐藏，详情占用整行。点「返回总览」可回到原组。
  - 规格、设计预览、任务和分层验收各自优先显示总览。原型可全屏查看并原位返回，任务页汇总进度，验收页显示验证回执和实机截图。
  - 在两组总览的 `## 方案目录` 及方案内的 `## 规格目录`、`## 设计目录`、`## 任务目录`、`## 验收目录` 下，用列表或表格中的相对链接排列阅读顺序。正文可自由编写，未列出的内容仍可打开。`./.lumine/cli plan check` 会提示重复、失效或跨目录的排序链接，仅有这些提示时检查仍通过。
- **变更透视（Change Lens）**：查看「未提交改动 / 上次拉取（`ORIG_HEAD..HEAD`）/ 最近 1 或 5 个 Commit」动了哪些导出符号、波及哪几篇 RepoWiki，告别 AI 黑盒改代码。阅读器静态资源默认由 Skill 包外置共享，不增加业务仓库体积。

## 开始使用

运行 Lumine 需要 **Node.js 22.18.0 或更新的正式版本**。业务项目可保留自己的 Node 版本，通过环境变量 `LUMINE_NODE` 为 Lumine 单独指定可执行文件路径。[运行环境与宿主说明](docs/adapter-compatibility.zh-CN.md#运行环境)

### 1. 安装接入入口

在终端任选一个来源安装同一个 `lumine-harness` Skill（不会修改当前目标工程）：

**GitHub（国际 / skills.sh）**

```bash
npx skills add 1uckyneo/lumine-harness -g
```

**Gitee（中国大陆推荐，直连无需访问 GitHub）**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git -g
```

### 2. 在目标项目里发出接入请求

从要接入的仓库根目录打开 Agent（前后端多仓库则从它们的共同父目录启动，该父目录本身可以不是 Git 仓库），发送：

> 用 lumine-harness 检查这个项目，采用中文优先。先给我看准备新增、修改和保留哪些文件，以及怎样恢复。

Agent 会先生成一份迁移提案（Migration Proposal），列明语言、宿主 Adapter、新增/保留/备份清单，并在探测到项目验证命令或前后端开发服务时，提议配置 `verify.commands` 或按需生成专属 `dev-servers` Skill。你核对确认后，再让它按提案落地。[接入升级与迁移机制](docs/repowiki/architecture/接入升级与迁移机制.md)

## 多宿主与升级

- **多宿主共用同一套规范**：Codex、Antigravity、Trae、Qoder、OpenCode 与 DeepSeek Harness 共用同一套项目规则和 4 个日常 Skill；真实宿主 Hook 自动被动记录运行观察证据，配置存在、静态检查通过和真实宿主生效分别报告。[宿主兼容性与限制](docs/adapter-compatibility.zh-CN.md)
- **升级已有项目**：按你的安装来源更新全局 Skill，再回到目标项目让 Agent 生成升级提案即可（自动保留已有 RepoWiki 知识、人工修订与恢复记录）：

```bash
# GitHub
npx skills update lumine-harness -g -y

# Gitee（覆盖重装，不依赖 GitHub API）
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git -g -y
```

**升级到 v3.9.1** 后，如果 Lumine 阅读器正在运行，执行 `./.lumine/cli wiki reader restart` 并刷新页面。要在离线版中使用新版布局，请重新导出到新目录。

**升级到 v3.9.0 时请注意**，`docs/` 下各目录只认 `README.md` 作为入口。阅读器忽略 `index.md`，其中的任务和验收记录也不参与统计。请让 Agent 逐个项目核对新旧文件，将独有内容归入相应的 README，修复链接并补齐已有方案的总览。保留原件和站点首页，确认迁移提案后再应用。

从 v3.8.0 起，在项目根目录运行 `./.lumine/cli version` 可查看项目和全局 Skill 各自的版本。加上 `--json` 可供脚本读取。命令只读取本机文件，不查询远端。全局更新只安装工具，项目仍需单独升级。旧项目升级前没有此命令，可查看 `.lumine/root.json` 的 `distributionVersion`。

Lumine 中文写作“[卢米安](https://www.zhihu.com/people/thrulife2gether)”。[浏览本仓 RepoWiki](docs/repowiki/README.md) | [维护者约定](AGENTS.md) | [项目资料导航](docs/README.md) | [反膨胀设计宪章](docs/repowiki/guides/架构演进与反膨胀宪章.md) | [MIT 许可证](LICENSE)
