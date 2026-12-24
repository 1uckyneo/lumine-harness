# 检查与证据

Windows 在项目根用 `node .lumine/wiki.mjs reader start`。下方 `./.lumine/cli wiki` 对应 `node .lumine/wiki.mjs`，`check` 对应 `node .lumine/check.mjs`，`adapter` 与 `skills` 用 `node .lumine/adapter-cli.mjs` 后接完整子命令，`verify`、`plan`、`version` 用 `node .lumine/core/workflow-cli.mjs` 后接完整子命令。自定义布局按 `.lumine/root.json` 的 `runtime` 定位。

对已完成迁移的当前格式项目，常规升级先核对项目文件、指纹和各已选入口，再运行回归并执行 `finalize --proposal <提案>`。增减适配无需收集全体宿主回执。首次接入、旧格式迁移和旧提案遵循原提案的证据要求。提交 `--host-evidence` 时按产品列出本次应用后真实观察的时间、会话和证据文件，未测项单独列出，不伪造回执。`adapter check current` 可能采用旧记录，不能单独用来识别本次会话。

`.lumine/cli` 检查项目结构、引用、符号锚点和方案包，并执行项目选定的验证命令。Agent 核实实际行为、界面体验和知识内容。交付物由用户验收，可分次确认各项。

## 常用命令

```bash
./.lumine/cli verify                     # 检查项目、RepoWiki、方案包和界面源码，执行项目验证命令
./.lumine/cli check health               # 核对项目根、配置、AGENTS 规范入口链接与分发完整性
./.lumine/cli check taste <path>         # 在指定文件或目录中查找可能的临时文案
./.lumine/cli plan check                 # 核对设计引用和人工签收依据
./.lumine/cli wiki audit                 # 检查符号锚点，提示可能的文档覆盖与阅读问题
./.lumine/cli wiki lens --range working  # 追踪文件与符号的变化，列出受影响的知识页
./.lumine/cli adapter check current      # 查看指针指向的配置与事件，可能来自旧会话
./.lumine/cli adapter status selected    # 汇总已选宿主的静态就绪与运行证据
```

只做诊断时可运行 `check health`、`wiki audit` 或 `wiki lens`。诊断结果不授予修改权限。

## 怎样读验证结果

- `check health` 核对根 `AGENTS.md`「规范入口 / Required standards」里的本地链接、锚点与自链。用代表性任务从根入口再查一次，确认能找到适用规则。重复目录链接等警告会列出，只有错误使检查失败。
- `check taste` 在 Vue、HTML、TSX 和 JSX 源码中提示可疑文案，给出路径、行号和命中词。通用提示不阻断交付，输入或读取错误仍会失败。指定目录时递归扫描。它不会运行项目命令。原有 CI 若依赖占位词使检查失败，需改用项目自己的检查规则。
- `verify` 从登记仓库中最多自动扫描 20 个变动的界面文件，分别报告候选数、已扫描数、超限路径和读取失败。非 Git 目录缺少增量依据。即使没有提示，涉及界面时仍由 Agent 打开实际页面，修复并复验发现的问题。
- `verify` 从项目根执行 `verify.commands`，命令失败会使验证失败。回执写入 `.lumine/local/verify-receipt.json`。`ok` 表示已执行检查的结果，`commandStatus` 区分 `passed`、`failed`、`skipped` 和 `not-configured`。使用 `--skip-commands` 跳过已配置命令时只完成部分验证。没有配置命令时，不得报告项目测试通过。
- 支持 Stop 的宿主通过代码指纹区分本轮代码变化与原有未提交代码。代码变化后，Stop 会核对整个工作区的指纹和验证结果。跳过已配置命令的回执不能替代完整验证。同一状态只提醒一次，允许停止不代表完成审查或人工签收。
- `wiki check` 和 `wiki audit` 核对结构、链接与符号。即使 `wiki lens` 显示文档有改动、指纹为 `current`，Agent 仍须对照源码复核正文和图解。
- 分开报告静态配置、实际 Hook 事件与宿主行为验证。Stop 后又有输入不能证明自动续跑，两次会话各自开始和停止也不能证明隔离。`not_tested`、`not_observable`、`not_applicable` 均不能计为通过。

## 分层记录与最终验收

交付时分四层报告。已有方案包时，将结果写入 `docs/plans/<方案名称>/validation/README.md`。

1. **自动化测试**。记录 `verify` 和实际运行的项目命令、失败项与跳过项。
2. **运行与实机**。记录真实浏览器或 CLI 操作、截图和日志。按需检查 Lumine 阅读器（`./.lumine/cli wiki reader start`）与项目服务（如 `dev-servers`）。不适用记为 `na`，缺少条件则说明未验证范围。
3. **知识同步**。说明受影响页面的复核、修订与 `.lumine/wiki.lock.json` 更新情况。按实现及时更新现状，复核哪篇就同步哪篇。用户签收全部范围后，再判断是否还有值得长期保留的内容需要补充。功能与业务规则进 `features/`，现有架构与模块内取舍进 `architecture/`，跨模块决定进 `decisions/`，规范与运维进 `guides/`。移动方案目录本身不能证明知识已升格。
4. **人工验收**。代码审查和 UI 审查共用已有的最终人工验收。用户可手改或在对话中整批、逐项验收。Agent 按 `lumine-run` 记录明确结论，不自行批准。
