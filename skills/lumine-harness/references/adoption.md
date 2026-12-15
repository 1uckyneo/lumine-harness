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

团队如使用 [Open Artifacts](https://github.com/openartifactsai/open-artifacts) 共享设计，推荐按方案包放入 `docs/plans/<方案名称>/design/open-artifacts/<名称>/`（如需单独指定历史父目录，可传 `--open-artifact-dir <目录>`；升级省略此项时保留项目已有 `.lumine/project.json` 设置）。Lumine 对 Open Artifacts 零强依赖且不维护宿主兼容表：若用户在改造中询问本机是否兼容 Open Artifacts，请由当前 Agent 自行查阅 `https://github.com/openartifactsai/open-artifacts` 最新文档并告知，绝不自动安装。

<!-- LH-ADOPT-03 -->
提案列出精确写入、保留、冲突、备份、语言、来源版本和宿主限制，同时根据 `inspect` 输出向用户提议三项可选增强（均需用户确认后落地）：
1. **自动建议 `verify.commands`**：依据 `inspect` 探测到的 `candidateVerifyCommands`（如 `pnpm typecheck`、`pnpm test`、`go test ./...`），经用户确认后写入 `.lumine/project.json`。
2. **按需生成项目 `dev-servers` Skill**：若 `inspect` 探测到 `candidateDevServices`（前后端、多端或 Worker 开发服务），按 [服务启停扩展配方](dev-servers-recipe.md) 向用户提议生成 `.agents/skills/dev-servers/`（纯库或无服务仓不生成）。
3. **补齐 `.gitignore` 卫生规则**：若 `inspect` 报告 `missingGitignorePatterns`（如 `.lumine/local/`、`.lumine-migrations/`、`**/.artifact.json`、`**/_agent/`），在提案中建议补齐，防止本机运行态、Open Artifacts 私有通道与浏览器缓存污染仓库。

按 [迁移策略](migration-policy.md) 保护实际内容和恢复状态。安装维护的同一具体范围已有授权时不重复询问；新范围或不可安全决定的冲突再请求用户决定。用户级配置和外部动作遵守独立授权范围。

采用与升级时，逐项核对旧 `AGENTS.md` 中的有效规则。保留基础边界与短路由（目标 ≤ 120 行，复杂多仓上限 ≤ 150 行），技术细则迁入项目 Wiki 所属规范，独有规则先迁后删。不默认生成根 `ARCHITECTURE.md` 或 `docs/FRONTEND.md`。

安装器在首次采用和升级时补齐项目资料导航 `docs/README.md` 与方案目录 `docs/plans/README.md`。保留人工维护的入口。若有旧版 `docs/index.md`，由 Agent 按[迁移策略](migration-policy.md)核对内容、引用和站点用途，合并后再决定是否移除。

- 在方案目录的 `## 方案目录` 下按阅读顺序列出真实方案，格式为 `- [名称](./方案名/specs/README.md)`。首次接入已有方案时补齐链接，新增、改名、归档时同步更新。
- 新建总览时，`docs/plans/README.md` 默认用「项目方案」作标题，首次归档成功后创建的 `docs/plans/archive/README.md` 用「归档方案」。在进行中总览的「方案目录」小节外链接「归档方案」。升级时核对并补齐已有归档的入口，保留项目自定的标题、说明和目录顺序。
- 项目有 `docs/references/` 时，由 Agent 维护其中的 `README.md`，说明现有参考资料的用途和访问边界，从项目资料导航链接过去。没有可列出的资料时，不创建空目录或占位页。

<!-- LH-ADOPT-04 -->
采用 [项目合同](harness-contract.md)，安装选定语言的四个日常 Skill、模板及 `.lumine/`，合并项目有效约束。按 [阶段交接指导](../assets/skills/lumine-plan/references/stage-handoff.md) 核对安装或升级后的根规则与日常 Skills：用户自然对话推进、Agent 自主路由 Skill、跨阶段弹性把关、阶段内自主推进。业务根规则保持宿主中立，所选 Adapter 的实际配置单独维护。安装后由当前 Agent 接续 `lumine-knowledge` 的 [建库与构图规范](../assets/skills/lumine-knowledge/references/建库与构图规范.md)：先运行 `./.lumine/cli wiki blueprint --json`，按真实架构与业务能力规划 100% 纯 Markdown 的 `docs/repowiki/`（`zh-CN` 项目正文文件名默认简体中文，4 个分类子目录固定小写英文），默认深入覆盖主要模块并交付贴合本项目的自然对话协作指南（禁止教用户背诵内部目录口令，**且必须在项目的 `Lumine 协作指南` 中同时收录「方案包阶段状态 7 项」与「分层验收状态 6 项」两张速查表**）。升级仅处理本次受影响的规则、指南、模块和缺口，保留已有知识与人工修改，不重刷全库。

<!-- LH-ADOPT-05 -->
完成后按 [检查与证据](runtime-checks.md) 运行 `./.lumine/cli verify`、`./.lumine/cli wiki audit` 与 `./.lumine/cli adapter check current` 验证分发、根解析和实际宿主状态，并从根 `AGENTS.md` 出发做冷启动验证：核对代表性任务能否准确路由到适用工程规范和四个日常 Skill（及可选 `dev-servers`），确认 **Lumine 阅读器**（`./.lumine/cli wiki reader start`）导航、离线 Mermaid 图解与源码抽屉正常。分别报告安装完成、自动化检查、运行/实机验证、知识覆盖、未验证项与下一步；迁移 `complete` 不表示内容齐备或人类验收完成。需要并行时读 [协作](worker-coordination.md)。
