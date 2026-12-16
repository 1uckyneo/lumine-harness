---
name: lumine-run
description: 按已确认的 specs/ 和 tasks/ 或明确授权的范围实施、修复和验证。用 ./.lumine/cli verify 核对结果，用 ./.lumine/cli wiki lens 找出需要更新的 RepoWiki 页面。仅要求诊断时只读调查。
---

# lumine-run：实施、诊断与分层验收

编写或审阅验收记录、排障报告或知识文档时，读 `writing-guides/writing.md`。编写、修改或审阅界面文案时，读 `writing-guides/ui-copy.md`。路径相对于项目根目录下 `.lumine/root.json` 指定的 `runtime` 目录，未指定时用 `.lumine`。

## 开工范围

- 只实施已确认的 `docs/plans/<方案名称>/`（`specs/` 和 `tasks/`）或明确授权的小范围改动。发现设计冲突或超出范围的风险时，先说明影响。
- 用户只要求排查、分析、审计或问答时，不改文件。根据源码和日志说明已知事实与待查问题。
- Hook 根据实际改动和 `./.lumine/cli verify` 的验证回执判断是否提醒，无需手写状态行。

## 实施步骤

1. 从根 `AGENTS.md` 找到适用规范，结合 `docs/repowiki/` 和源码核实接口。如果 `specs/` 引用了 [Open Artifacts](https://open-artifacts.ai/zh/) 工程而本机未安装，按已确认的规格和 `design/open-artifacts/<名称>/` 中可读的文本、标记、样式与导出文件继续实施。不要假定文件名或格式，也无需安装插件。只有用户明确要实时编辑设计工程时，才查官网核对当前宿主是否支持。
2. 有方案包时，开工后将 `specs/README.md` 的 `status` 设为 `in-progress`。按 `tasks/<任务名>.md` 的 `[NEW]` / `[MODIFY]` / `[DELETE]` 项实现并测试，完成后将 `- [ ]` 改为 `- [x]`，按需更新 `tasks/README.md`。实机验证需要本地服务时，优先用项目已有的 `.agents/skills/dev-servers/SKILL.md` 启停服务。
3. 运行项目检查。
   ```bash
   ./.lumine/cli verify
   ```
   命令会检查项目健康状况、RepoWiki 链接和源码符号、方案包及人工验收状态，对改动过的界面文件运行 `check taste`，再执行 `.lumine/project.json` 中配置的 `verify.commands`。验证回执 `.lumine/local/verify-receipt.json` 记录当前工作区指纹。
   通用占位词命中只提供线索。说明跳过的命令和未覆盖的路径，另行核对项目的硬性规则。按下文完成本批审查。
4. 查看本次改动对项目文档的影响。
   ```bash
   ./.lumine/cli wiki lens --range working
   ```
   核对受影响的源码符号和 `docs/repowiki/` 页面，更新过时内容后运行 `./.lumine/cli wiki sync --all` 刷新 `.lumine/wiki.lock.json`，再运行 `./.lumine/cli verify`。
5. 有方案包时，在 `validation/README.md` 逐层记录测试条件、操作、实际结果和证据位置。把专项报告、脱敏截图或日志放在同一目录并链接过去。例如只看到提交成功，还不能断言刷新后数据依然存在。自动化、实机和知识同步均通过后，可将 `specs/README.md` 的 `status` 设为 `verified`。
   - **自动化测试（Automated）**：以 `./.lumine/cli verify` 与真实测试输出为准。
   - **运行/实机（Runtime）**：真实页面、CLI 或终端运行与截图证据；不适用标 `na`。
   - **知识同步（Knowledge）**：受影响的 `docs/repowiki/` 页面是否已核实并同步（含结构复核结论）。
   - **人工验收（Human）**：**严禁 AI 代填 `approved`**；保留 `pending` 等待人类最终确认。收到明确签收后，按对应验收项记录确认原意与依据，日期、模板或相邻项的结论不能代替该项证据。
   - 交付前核对 `tasks/README.md`、`validation/README.md` 及已有设计产物的 `design/README.md`，补齐遗漏的链接。更新进度与证据时保留目录顺序。
6. 用户确认交付后，按内容类型更新 `docs/repowiki/{features,architecture,decisions,guides}/`。根据 `wiki lens` 提示的未覆盖模块和 `wiki audit` 标出的范围过宽的文档，判断是否需要增补、拆分、合并或改名。复核后执行 `./.lumine/cli plan archive <方案名称>`，将方案包移入 `docs/plans/archive/`。
   - 归档命令不改写总览。失败时保留原条目。成功后创建或更新 `docs/plans/archive/README.md`，新建时用 `# 归档方案`。将方案从 `docs/plans/README.md` 的 `## 方案目录` 移到归档总览的同名小节，只登记一次。修复两份总览中的相关链接，保留项目自定的标题、说明和其他条目的顺序。
   - 在进行中总览的目录小节外保留 `[归档方案](./archive/README.md)` 链接。最后一个方案归档后，仍保留进行中总览并注明当前无进行中方案。

## 交付前如何审查

连续小修合并为一批。UI 和代码都优先委派未参与实施的 Agent 只读审查。根据当前会话实际可用的工具、权限和证据选择或复用审查者。交代范围、约束、版本或差异、已做的检查与限制，请审查者给出可复现的问题、影响和位置。修复由实施 Agent 负责。

- **影响界面时通常先审 UI。** 在真实页面或已确认的原型上走通主要任务，按需检查加载、空白、失败和恢复状态。观察信息层级、间距、文案、长内容、窄屏、键盘焦点和操作反馈。涉及持久化时，刷新或重新打开核对结果。只保留必要的脱敏截图或操作记录。确认问题后，在授权范围内及时修复，复验受影响的界面后审代码。无界面影响时直接审代码。
- **审查修正后的代码。** 结合差异和调用方检查行为、边界条件、权限、数据丢失风险、兼容性、回归和测试缺口。确认问题后修复并重测。修复影响界面时先复验相关 UI，再补审代码差异。底层契约未稳或暂缺实测条件时，可先审相关代码，记录缺口，条件具备后补验。
- **核对最终版本。** 审查仍在运行时持续跟进原任务，不设等待时限，不重复派发。确认中断后恢复或重新委派。确实无法独立审查时自行复核，说明限制。仅有 Hook 事件不能证明已独立审查。将审查方式、范围、证据、修复及缺口写入已有验收记录或交付说明。后续变动补审并重跑受影响的检查。沿用一次最终人工验收，由用户决定是否接受最终产物。
