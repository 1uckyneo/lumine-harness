# 在不同 Agent 中使用 Lumine Harness

本文适用于已经完成 Lumine Harness 项目接入的工程。Harness 根目录是包含 `.lumine/root.json` 和 `.lumine/cli` 的工程目录；如果还没有这些文件，请先返回[中文 README](../README.zh-CN.md)完成接入。

下面列出的是各产品的接入方式和 Lumine Harness 仓库已经提供的 Adapter，不代表你本机的当前会话已经验证通过。

## 找到你使用的 Agent

| Agent | 接入后的使用方式 | 第一次要做什么 | 使用时的主要差异 |
| --- | --- | --- | --- |
| Codex | 项目接入后直接使用 | 从 Harness 根目录开启新会话 | 原生发现 `.agents/skills`；项目 Hook 负责会话入口、结束检查和继续处理 |
| Antigravity | 项目接入后直接使用 | 从 Harness 根目录开启新会话 | 原生发现 `AGENTS.md` 与 `.agents/skills`；项目 `.agents/hooks.json` 提供会话入口与结束检查；Hook 失败时默认放行，Stop 基于工作区 diff 指纹与 `./.lumine/cli verify` 回执评估并跳过取消／错误／未完全空闲停止 |
| Trae | 完成一次设置后使用 | 在“设置 > 规则 > 导入设置”启用 `AGENTS.md`，在“设置 > 技能与命令 > 导入设置”启用 `.agents` 技能目录，并在“设置 > Hooks”启用项目 Hook，然后开启新会话 | 设置完成后原生发现 `.agents/skills` |
| Qoder | 优先用原生 Skill | 从项目根打开新会话，检查导入和项目 Hook 设置 | 项目共享 `.qoder/settings.json`。宿主无法发现 Skill 时由适配指引读取同一份文件 |
| OpenCode | 项目插件 | 在项目根启动并核对插件加载 | 入口为 `.opencode/plugins/harness.js`。观察工具调用和空闲事件，无等效的停止前拦截 |
| DeepSeek Harness | 完成配置后试用 | 运行 `./.lumine/cli adapter install deepseek-harness`，授权修改用户 profile，执行命令返回的 `dsh plugin` 安装指令，再开启新会话 | 当前属于开发预览，不应作为高风险操作的唯一门禁 |

项目 Skill 只在 `.agents/skills/` 维护。原生发现、读取正文、触发 Hook 和完成任务分别验证。只出现 Skill 名称不能证明读取了项目文件。适配实现随项目放在 `.lumine/`，宿主发现所需的入口留在宿主指定目录。

项目阅读器只依赖项目文件与受支持的 Node.js，Windows 可用 `node .lumine/wiki.mjs reader start`。本次会话身份明确时，Agent 可按根 `AGENTS.md` 提醒缺少的适配。未加载项目规则或 Skill 时不能保证提示出现。直接运行命令不要求宿主身份。

## 运行环境

遵循 [Node 支持政策](../README.zh-CN.md#开始使用)。Bash 启动器和 Codex 的 POSIX 命令可直接选择 `LUMINE_NODE`。其他内联命令及 Codex `commandWindows` 需先能用 `node` 启动，再按 `LUMINE_NODE` 的绝对路径选择实际执行程序。直接运行 `node` 时请显式选择符合要求的版本。桌面应用收到的 PATH 可能不同，需用新会话核对。Node 预检失败只报告环境问题，不要求模型续跑。

OpenCode 在自身 Runtime 中嵌入 Harness Core，需要分别核实 API 兼容性与真实宿主行为。Bun 的 Node 兼容版本字段不能证明它在 Node 下执行；Node 命令政策本身不会拒绝或认证 Bun。静态配置、实际进程兼容性与宿主生命周期验证分别报告。采用和升级保留业务 `package.json`、`.nvmrc`、依赖和用户运行环境配置。

## 最关键的 Hook 差异：结束前能不能先检查

多数产品都能在新会话开始或提交提示时补充工程上下文。真正影响长任务闭环的是：Agent 准备结束时，宿主是否提供停止前门禁（Stop Gate）。本文把各产品提供的这类结束前能力统称为 Stop Gate；它不一定是产品中的实际事件名称。

这些差异不是把 `.codex` 改成另一个目录名就能解决。不同 Agent 的 Hook 没有统一协议：配置位置、事件名称、触发时机和返回值都可能不同；有的 Hook 可以阻断当前动作并向 Agent 反馈，有的只能在动作结束后收到通知；失败时也可能分别采用默认阻断或默认放行。Lumine Harness 的 Adapter 可以把已有协议转换为统一的 Harness 语义，但不能补出宿主本身没有提供的生命周期能力。

Stop Gate 在本轮真正结束前执行。它基于真实工作区改动与 `./.lumine/cli verify` 验证回执决定允许结束、要求继续，或把需要决策、凭据和人工操作的事项交还给人。结束后的日志或通知事件不能替代它。

| 情况 | Agent | 对使用者的影响 |
| --- | --- | --- |
| 有停止前门禁，宿主协议允许 Adapter 请求继续 | Codex、Qoder、Trae | 未完成的长任务可以先检查，再继续推进 |
| 有停止前门禁，但存在产品限制 | Antigravity、DeepSeek Harness | Antigravity Hook 失败或超时默认放行，Stop 基于工作区 diff 指纹与 `./.lumine/cli verify` 回执做结束前检查并跳过取消／错误／未完全空闲停止；DeepSeek Harness 仍是开发预览 |
| 没有对等的停止前门禁 | OpenCode | 可以读取工程资产并执行核心流程，但不能在停止前阻止过早结束；任务未完成时需要人发起下一轮 |

OpenCode 的 `session.idle` 发生在 Agent 已经进入空闲状态以后。Lumine Harness 的 OpenCode Adapter 只把它用于结束后审计；它不能当作 Stop Gate，也不能可靠地自动重新进入本轮任务。

## 检查是否已经生效

完成上表中的首次设置后，从 Harness 根目录开启新会话，然后发送：

```text
检查当前 Agent 的 Lumine Harness 是否已经生效。
```

检查结果会告诉你：

- 现在能不能开始；
- 还需要完成什么一次性设置；
- 当前产品有哪些会影响使用的限制；
- 接下来应该做什么。

这项检查是只读的，不会修改业务代码或项目文档。

如果结果显示“无法识别当前 Agent”：

1. 确认当前会话是从 Harness 根目录新开的；
2. 仍无法识别时，让 Agent 运行 `./.lumine/cli adapter check <product>`，把 `<product>` 换成当前产品标识；
3. 显式产品检查只能确认工程配置和已知限制，不能证明本次会话已经实际触发 Hook。

显示“可以开始”后，就可以提出第一项真实需求。显示仍有设置未完成时，按结果完成设置，再开启新会话复查。

Skill 发现方式和 Hook 能力改变自动化方式，不改变 Spec、Plan、Wiki 与证据的职责。四个日常能力是 lumine-plan、lumine-run、lumine-knowledge、lumine-design；检查属于 Runtime。只验证任务可以报告失败后完成，不会因此自动转为修复。

普通使用者到这里就足够了。只有维护 Adapter 或排查产品协议时，才需要阅读 [Adapter 调试与发布检查](adapter-verification.zh-CN.md)。

## 官方能力参考

- [Codex Skills](https://developers.openai.com/codex/skills/) 与 [Hooks](https://developers.openai.com/codex/hooks/)
- [Antigravity Skills](https://antigravity.google/docs/skills) 与 [Antigravity Hooks](https://antigravity.google/docs/hooks)
- Qoder [国内工作台](https://docs.qoder.cn/qoder/hooks)、[国内 IDE](https://docs.qoder.cn/user-guide/skills)、[国内 CLI](https://docs.qoder.cn/cli/hooks) 与 [国际 CLI](https://docs.qoder.com/cli/hooks)。[国内 CLI 用户规则](https://docs.qoder.cn/cli/memory) 在 `~/.qoder-cn/AGENTS.md`，[国际 CLI](https://docs.qoder.com/cli/memory) 在 `~/.qoder/AGENTS.md`。国内工作台另读用户 `~/.qoder-cn/settings.json` 和项目个人 `.qoder/settings.local.json`。只合并项目共享配置。分别核对根与子目录规则、重复 Hook 和禁用状态，CLI 的 `command` 与 `args` 分离调用不能证明其他入口也已执行。
- [Trae Skills](https://docs.trae.cn/ide_skills) 与 [Trae Hooks](https://docs.trae.cn/ide_automate-actions-with-hooks)
- [OpenCode Skills](https://opencode.ai/docs/skills/)、[OpenCode Plugins](https://opencode.ai/docs/plugins/) 与 [停止前事件提案](https://github.com/anomalyco/opencode/issues/16626)
- [DeepSeek Harness 版本](https://github.com/deepseek-ai/deepseek-harness/releases) 与 [Hook 桥接](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/experimental/hooks-codex/README.md)。先核对项目 Skill、桥接包与目标 profile 版本。安装、更新或移除个人插件均需单独授权。

## 本次验证范围

v4.5.0 在 macOS 核对了 Qoder CLI 1.2.5 项目四个 Skill 的列表。未登录，未核实对话、规则优先级或真实 Hook。OpenCode 1.19.6 使用本地模拟模型响应，实测发现四个 Skill、加载 `.js` 插件、调用全部四个项目 Skill 并记录空闲事件。DeepSeek Harness 0.3.0-rc.5 为桥接匹配目标，未修改用户配置。Antigravity 2.43.0、Trae CN 3.4.39 和 Qoder CN 0.6.11 的本机版本信息只说明检查环境。详见[分层验证记录](plans/阅读器随仓交付与宿主适配/validation/README.md)。

## 无状态门禁与被动观察机制

仅在宿主提供停止前事件且实际调用入口时，门禁才可核对工作区指纹和 `verify` 回执。同一指纹只提醒一次。OpenCode 的 `session.idle` 只记审计。运行记录保存在 `.lumine/local/runtime/observations/<product>.json`。常规升级检查受管文件、选择和入口后收尾，分产品报告实际运行、未测试和手动步骤。首次采用、旧格式转换和既有提案保留原证据要求。
