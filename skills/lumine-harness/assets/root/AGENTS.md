# 项目协作约定

> 本文件作为每次会话常驻上下文的**精简地图入口**（建议控制在 120 行以内，复杂多仓不超过 150 行）：只保留范围红线、授权规范索引与任务路由；详细工程规范、架构全文与指南均维护在 `docs/repowiki/` 中。

## 范围与基础约束

{{implementation_surface}}

在实际实现仓内执行代码、验证与 Git 操作。Harness 根由 `.lumine/root.json` 及项目身份确定，不用最近 Git 根替代。保留可写／只读边界、已有修改与恢复资料；不自动提交、推送、部署、切分支或改写历史。敏感值、私有地址、项目外本机绝对路径和客户资料不进入公共文档、日志或截图。`.lumine/local/` 含本机态与私有资料，不能整体当作缓存清理。

## 规范入口

{{standards_entry}}

涉及代码、测试或工程规则编辑前，先完整读取此处声明的规范索引，再按任务读取规范、当前模板与示例；搜索命中和摘要不能代替必读。规则只维护一份正文，普通文档或知识同步不改变规范和授权。

## 首次使用 Lumine

本会话首次处理本项目的 Lumine 任务时，只用当前系统上下文明确的宿主产品或本会话可信事件识别宿主。只传产品标识，不提取系统提示。模型名、历史记录、`check current` 或目录不能证明当前宿主。身份不明或冲突时跳过。

身份明确时，在项目根执行 `node .lumine/adapter-cli.mjs adapter check <产品标识> --json`。仅在有效 `selectedAdapters` 未选该产品且 `products[0].setup.status` 为 `not_selected` 时，提醒维护者保留原有选择并补接。已选缺件、需个人设置、版本未列出或检查失败分别说明，缺少实测不代表缺少适配。提示只随答复给一次，不拦截任务、不自动安装或改配置。换项目、宿主、分支配置变化或用户要求时复查。

Windows 用 Node.js 22.18.0 或更新正式版，`node .lumine/wiki.mjs reader start` 启动随仓阅读器。下文 `./.lumine/cli wiki` 可换为 `node .lumine/wiki.mjs`，`verify` 和 `plan` 用 `node .lumine/core/workflow-cli.mjs` 后接原子命令与参数。

## 工作与资料入口

- [README](README.md)：项目启动与使用。
- [项目知识（RepoWiki）](<{{wiki_entry}}>)：以 Markdown 记录项目概况、产品功能与业务规则（`features/`）、系统架构（`architecture/`）、长期决定（`decisions/`）与指南（`guides/`）。
- [项目资料导航](docs/README.md) 汇总资料入口。[方案目录](docs/plans/README.md) 列出当前方案，新增、改名或归档时同步更新。
- **Lumine 阅读器**：运行 `./.lumine/cli wiki reader start`（支持 `status | restart | stop`，或前台 `wiki serve` / 离线导出 `wiki export --offline --out <新目录>`）浏览 `项目知识 | 项目方案 | 变更透视`。

用户通常直接用自然语言聊需求、给出项目内外初稿路径或推进开发，不必手动提及 Skill 名称、内部目录名或 CLI 命令。Agent 应根据当前对话意图和任务阶段**自主判断并完整读取**适用 Skill 文件（不以名称命中代替读取），在同一对话内平滑衔接：

- 需求讨论、初稿消化、Grill 澄清、领域建模、规格（`specs/`）与分阶段任务蓝图（`tasks/`）：[lumine-plan](.agents/skills/lumine-plan/SKILL.md)。
- 视觉与交互设计（离线多板 HTML 原型 / Open Artifacts 设计工程 / 原位前端页面）：[lumine-design](.agents/skills/lumine-design/SKILL.md)。
- 实施、修复、诊断、UI 审查、代码审查与分层验收：[lumine-run](.agents/skills/lumine-run/SKILL.md)。
- RepoWiki 建库、功能升格、变更透视与 **Lumine 阅读器**启停与离线导出：[lumine-knowledge](.agents/skills/lumine-knowledge/SKILL.md)（严禁因业务泛词“知识库/知识库阅读器”误触发）。

## 阶段把关与收尾验收

产品或架构变更采用**弹性把关**（细则见 [阶段交接](.agents/skills/lumine-plan/references/stage-handoff.md)）：复杂、跨模块或高风险需求默认在 `docs/plans/<方案名称>/` 依次完成 `specs/`（及按需 `design/`）与 `tasks/` 人类确认后再实施；若用户确认完方案/原型后明确要求直接开工，且拆解 `tasks/` 未发现超预期范围或隐藏风险，补齐 `tasks/` 蓝图落盘后即可顺滑进入实施。阶段内自主推进，不重复请示；明确的小范围修复、纯问答与仅诊断不建方案包直接处理。

代码改动完成后，运行 `./.lumine/cli verify` 执行项目健康、RepoWiki 校验、方案包检查、UI taste 与配置验证命令，并用 `./.lumine/cli wiki lens` 核对源码变动对 RepoWiki 的影响。自动化测试、实机运行、知识同步与人工验收分层报告。用户可手改或在对话中整批、逐项验收。Agent 只记录用户明确的决定。全部交付范围获确认后，按 `lumine-run` 沉淀长期知识并归档已有方案。
