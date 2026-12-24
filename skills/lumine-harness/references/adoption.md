# 采用与升级

<!-- LH-ADOPT-01 -->
从用户指定的目标开始检查仓库边界、已有规则与未提交修改。单仓以业务根为目标，多仓以能够覆盖关联仓库的共同目录为目标，该目录可以没有 Git。需要判定时读 [目标形态](target-topology.md)。同时盘点既有规则、架构文件、规范与示例、业务记忆、原始参考、私有资料、项目验证命令与本地开发服务能力，按 [采用交付与验收](../assets/skills/lumine-knowledge/references/delivery.md) 安排去向；目录存在不代表内容已归位。

区分团队规则与机器本地覆盖。个人约定可以约束本轮执行。未经明确共享授权，个人分支、私人 Skill 的内容、私有路径和个人操作习惯只留在本机，不作为共享 `AGENTS.md`、知识正文或规则来源。

<!-- LH-ADOPT-02 -->
先确定语言和选中的宿主 Adapter，再生成具体迁移提案。实际运行安装工具的进程需使用 Node.js 22.18.0 或更新的正式版本。直接运行 `.mjs` 命令时，在命令中使用符合要求的 Node；生成的外部 Hook 和安装后的 CLI 启动器可从各自启动环境读取 `LUMINE_NODE`（可执行文件的绝对路径），未设置时使用各自 `PATH` 中的 Node。遇到版本拒绝，在任何工程写入前报告实际版本、最低要求和修正方式。保留业务 `package.json`、`.nvmrc`、依赖和用户环境配置。使用分发 Skill 中的工具：

```bash
node scripts/harness-manager.mjs inspect <target-root>
node scripts/harness-manager.mjs proposal <target-root> --locale zh-CN --adapters <list-or-none> --output <proposal.json>
node scripts/harness-manager.mjs adopt --proposal <proposal.json>
```

已有项目可在项目根目录运行 `./.lumine/cli version`，查看项目使用的 Lumine 版本和本机检测到的全局 Skill 版本。该命令只读本地文件，不联网检查最新版本。旧项目若还没有此命令，可查看项目 `.lumine/root.json` 和全局 Skill 目录下 `assets/harness/root.json` 的 `distributionVersion` 字段。

更新全局 Skill 后，已有项目仍需单独升级。使用 `upgrade --plan <target-root> --locale zh-CN --output <proposal.json>` 生成提案，核对并确认后再用 `upgrade --apply --proposal <proposal.json>` 应用。路径含空格时加引号，执行前替换命令中的占位符。

在 Git 仓库核对 `.lumine/wiki-reader/`、`.lumine/managed.json`、`.gitattributes` 与所选入口均可跟踪，检查忽略规则、换行和过滤器。检查实际待提交文件及总大小，在干净检出中运行阅读器。仅提交清单列出的阅读器文件，不提交缓存、日志、个人设置或恢复材料。保留旧 `reader-source.json`，新运行时忽略它与 `LUMINE_READER_DIR`，`--bundle-reader` 仅作兼容。合并根 `AGENTS.md` 时保留“首次使用 Lumine”短指引。`--adapters` 传完整选择，单独授权后才能修改个人配置。

[Open Artifacts](https://open-artifacts.ai/zh/) 可选。团队共享设计时，建议将文件放到 `docs/plans/<方案名称>/design/open-artifacts/<名称>/`。可用 `--open-artifact-dir <目录>` 指定已有的父目录，升级时省略该参数会保留原设置。用户询问兼容性时，查阅官网最新说明，核对当前宿主。未经授权不安装外部插件。

<!-- LH-ADOPT-03 -->
提案逐项列出将写入、保留、备份的文件和冲突处理方式，并标明语言、来源版本与宿主限制。Agent 根据 Git 边界、工作区声明、源码入口和项目说明核实仓库归属与拓扑。升级时保留项目显式配置，说明与 `inspect` 发现的差异。仅有 `go.mod` 不能确定验证命令、常驻服务、架构类型或知识覆盖情况。

`inspect` 列出清单路径、脚本名和基础设施文件。只有能确定包管理器时，才从 `package.json` 已声明的脚本中提取命令候选。候选为空时，Agent 仍需查阅 CI、项目脚本和使用说明。以下变更按已确认的提案范围执行。

1. **项目验证**。核对根目录的 `candidateVerifyCommands`、CI 实际执行的命令和前置条件。确认命令从项目根目录执行时能覆盖目标模块，再把选定命令写入 `.lumine/project.json` 的 `verify.commands`。子目录的命令需明确工作目录。
2. **开发服务**。逐项核实 `candidateDevServices` 的工作目录、启动方式和依赖，优先复用已有管理脚本。确需常驻服务时，按[服务启停扩展配方](dev-servers-recipe.md)提议生成 `.agents/skills/dev-servers/`。纯库或无服务仓跳过。
3. **忽略规则**。对照 `missingGitignorePatterns` 核实 `.gitignore`。保留原规则，在同一份变更里补齐 `.lumine/local/`、`.lumine-migrations/` 的保护。使用 Open Artifacts 时按需补充 `**/.artifact.json`、`**/_agent/`。

按 [迁移策略](migration-policy.md) 保护实际内容和恢复状态。安装维护的同一具体范围已有授权时不重复询问；新范围或不可安全决定的冲突再请求用户决定。用户级配置和外部动作遵守独立授权范围。

采用与升级时，逐项核对旧 `AGENTS.md` 中的有效规则。保留基础边界与短路由（目标 ≤ 120 行，复杂多仓上限 ≤ 150 行），技术细则迁入项目 Wiki 所属规范，独有规则先迁后删。不默认生成根 `ARCHITECTURE.md` 或 `docs/FRONTEND.md`。

安装器在首次采用和升级时补齐项目资料导航 `docs/README.md` 与方案目录 `docs/plans/README.md`。保留人工维护的入口。若有旧版 `docs/index.md`，由 Agent 按[迁移策略](migration-policy.md)核对内容、引用和站点用途，合并后再决定是否移除。

- 在方案目录的 `## 方案目录` 下按阅读顺序列出真实方案，格式为 `- [名称](./方案名/specs/README.md)`。首次接入已有方案时补齐链接，新增、改名、归档时同步更新。
- 新建总览时，`docs/plans/README.md` 默认用「项目方案」作标题，首次归档成功后创建的 `docs/plans/archive/README.md` 用「归档方案」。在进行中总览的「方案目录」小节外链接「归档方案」。升级时核对并补齐已有归档的入口，保留项目自定的标题、说明和目录顺序。
- 项目有 `docs/references/` 时，由 Agent 维护其中的 `README.md`，说明现有参考资料的用途和访问边界，从项目资料导航链接过去。没有可列出的资料时，不创建空目录或占位页。

逐项检查提案中标为 `preserve` 的项目 Skill。保留项目约束，对照新版在授权范围内合并缺失的指引，尤其核实 `lumine-run` 的审查步骤。升级后检查实际生效的正文和版本。

<!-- LH-ADOPT-04 -->
按[项目合同](harness-contract.md)安装所选语言的四个日常 Skill、写作指南、模板及运行文件。对照[阶段交接指导](../assets/skills/lumine-plan/references/stage-handoff.md)核对已有规则，保留有效约束和历史证据。根规则保持宿主中立，单独维护所选 Adapter 的配置。

接入后由 Agent 使用 `lumine-knowledge`，运行 `./.lumine/cli wiki blueprint --json`，对照源码、配置和现有文档复核候选主题与覆盖缺口，再按[建库与构图规范](../assets/skills/lumine-knowledge/references/建库与构图规范.md)记录已有模块和决定。按[交付说明](../assets/skills/lumine-knowledge/references/delivery.md)把[《Lumine 协作指南》](collaboration-guide.md)完整正文放进项目 RepoWiki。安装器保留已有知识，升级时由 Agent 核对受影响的内容，保留文档 ID 和链接。先将项目特有的有效补充合并到相应文章，再更新通用正文。遇到无法确定去向的人工修改，保留原稿并说明。

项目只需一份与当前语言对应的通用指南。核对正文、摘要、章节链接、来源和阅读器入口，保留有效的本地规则。项目用法留在已有专题，指南和导航不追加定制案例。日常任务按需读取对应 Skill 和项目规范，无需把整篇教程列为每个阶段的必读资料。

<!-- LH-ADOPT-05 -->
完成后按 [检查与证据](runtime-checks.md) 运行 `./.lumine/cli verify`、`./.lumine/cli wiki audit` 与 `./.lumine/cli adapter check current` 核对分发、根解析与运行记录。`current` 可能指向旧会话，当前宿主以本次会话的明确身份为准，实际行为须另行验证。从根 `AGENTS.md` 出发做冷启动验证：核对代表性任务能否准确路由到适用工程规范和四个日常 Skill（及可选 `dev-servers`），确认 **Lumine 阅读器**（`./.lumine/cli wiki reader start`）导航、离线 Mermaid 图解与源码抽屉正常。分别报告安装完成、自动化检查、运行/实机验证、知识覆盖、未验证项与下一步；迁移 `complete` 不表示内容齐备或人类验收完成。需要并行时读 [协作](worker-coordination.md)。
