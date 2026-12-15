# Lumine Harness

[English](README.md) | 简体中文 | **当前版本 v3.10.0** | [![skills.sh](https://skills.sh/b/1uckyneo/lumine-harness)](https://skills.sh/1uckyneo/lumine-harness)

Lumine Harness 是一套和编程 Agent 协作的工具。开发前，你可以和 Agent 反复讨论需求、试用原型，确认这次要做什么。代码改完后，你可以查看哪些功能受影响、哪些测试已通过、还有什么需要亲自验收。

方案、任务和项目知识都用 Markdown 保存在项目里。即使换了会话或有新同事接手，也能查到当初为什么这样做。

[开始使用](#开始使用) | [如何与 Agent 协作](#如何与-agent-协作) | [Lumine 阅读器](#lumine-阅读器) | [版本与升级](#版本与升级)

## 开始使用

需要 **Node.js 22.18.0 或更新的正式版本**。如果项目使用其他版本，可以用 `LUMINE_NODE` 为 Lumine 指定 Node 可执行文件的绝对路径。[运行环境说明](docs/adapter-compatibility.zh-CN.md#运行环境)

### 1. 在终端安装

下面两条命令任选一条。这一步只安装全局 Skill，不会改动项目文件。

**从 GitHub 安装**

```bash
npx skills add 1uckyneo/lumine-harness -g
```

**从 Gitee 安装（中国大陆推荐）**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git -g
```

### 2. 在项目中接入 Lumine

新项目可以直接打开空目录。已有项目请用 Agent 打开仓库根目录。如果前后端分属多个仓库，打开它们的共同父目录即可。这个目录本身可以不是 Git 仓库。

在 Agent 的对话框里发送下面这段话。

> 请用 lumine-harness 检查这个项目，用中文写文档。先给我看迁移提案，列出要新增、替换、保留和备份的文件，告诉我怎么恢复。等我确认再改。

Agent 会先检查项目，给出迁移提案（Migration Proposal）。重点看已有的工程规范会怎样保留、哪些文件有冲突，以及你使用的编程工具还需要哪些设置。**你确认后，Agent 才会修改项目文件。**

接入完成后，从 `docs/README.md` 可以找到项目知识和方案。想先看看效果，可以直接浏览 [Lumine Harness 自己的知识库](docs/repowiki/README.md)。

## 如何与 Agent 协作

直接说你想做什么、这次希望做到哪一步。

> 我想做一个活动报名页，满员后可以候补。先帮我梳理报名规则，哪些地方需要我决定？先别写代码。

讨论清楚后，你可以让 Agent 把规则写成一份规格，读完再提修改意见。你可以先试用原型，确认规则后再让它拆分任务。等你同意开工，Agent 才开始写代码、跑测试，并记录验证结果。

如果有人取消报名，空出的名额该留给谁、留多久？[《Lumine 协作指南》](skills/lumine-harness/references/collaboration-guide.md)接着这个例子，演示怎样改规格、试原型、拆任务，最后核对验收结果。

Agent 会按需选用 `lumine-plan`、`lumine-design`、`lumine-run` 和 `lumine-knowledge`。你不用记住它们的名字。设计时还可以选用 [Open Artifacts](https://open-artifacts.ai/zh/)。[查看四个 Skill 的分工和文件位置](docs/repowiki/architecture/Skill体系与工作流.md)

## Lumine 阅读器

在项目根目录运行以下命令，打开终端显示的本地地址。

```bash
./.lumine/cli wiki reader start
```

- **项目知识**可以搜索文档、看架构图、对照源码。
- **项目方案**可以审阅规格、试用原型、查看任务进度和验收记录。
- **变更透视**可以从代码改动找到可能需要更新的文档。

需要离线阅读时，在阅读器右上角导出，解压后打开 `index.html`。[更多阅读器操作](docs/repowiki/guides/常用指令与阅读器.md)

## 版本与升级

在项目根目录运行 `./.lumine/cli version`，可以查看项目版本和本机检测到的全局 Skill 版本。加 `--json` 可查看结构化结果。命令只读本地文件，不联网查询最新版。

按原安装来源选择一条命令，更新全局 Skill。

**GitHub**

```bash
npx skills update lumine-harness -g -y
```

**Gitee**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git -g -y
```

**已有项目需要分别升级。** 在每个项目中请 Agent 检查版本并给出升级提案，核对人工修改和备份清单后再确认。升级后重新查询版本。如果阅读器正在运行，执行 `./.lumine/cli wiki reader restart` 并刷新页面。

不同编程工具支持的自动化操作有所不同。查看接入报告时，请分清哪些配置已经写入、哪些静态检查已通过、哪些功能在当前工具里实际运行过。

[宿主兼容性与限制](docs/adapter-compatibility.zh-CN.md) | [更新记录](CHANGELOG.md) | [维护说明](AGENTS.md) | [MIT 许可](LICENSE)

Lumine 中文写作“[卢米安](https://www.zhihu.com/people/thrulife2gether)”。
