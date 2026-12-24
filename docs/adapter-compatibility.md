# Using Lumine Harness with Different Coding Agents

This guide is for projects that have already adopted Lumine Harness. The Harness root is the project directory that contains `.lumine/root.json` and `.lumine/cli`. If those files do not exist yet, follow the adoption steps in the [README](../README.md) first.

The table describes each product's setup path and the Adapter provided by the Lumine Harness repository. It does not claim that your current local session has already been verified.

## Find your coding agent

| Agent | How to use it after adoption | Start here | Main difference |
| --- | --- | --- | --- |
| Codex | Use it directly after project adoption | Start a new session from the Harness root | Discovers `.agents/skills` natively; project Hooks provide session entry, completion checks, and continuation |
| Antigravity | Use it directly after project adoption | Start a new session from the Harness root | Discovers `AGENTS.md` and `.agents/skills` natively; `.agents/hooks.json` provides session entry and stop checks; Hooks fail open and Stop evaluates workspace diff fingerprints against the `./.lumine/cli verify` receipt while skipping canceled, errored, or non-idle stops |
| Trae | Use it after one-time setup | Enable `AGENTS.md` under Settings > Rules > Import Settings, enable the `.agents` Skill directory under Settings > Skills and Commands > Import Settings, and enable project Hooks under Settings > Hooks; then start a new session | Discovers `.agents/skills` natively after setup |
| Qoder | Prefer native Skills | Open a fresh session at the project root and check imports and project hooks | Merge shared `.qoder/settings.json`. The adapter points to the same files when native discovery is missing |
| OpenCode | Project plugin | Start at the project root and check loading | `.opencode/plugins/harness.js` observes tools and idle events. No equivalent pre-stop gate |
| DeepSeek Harness | Try it after profile setup | Run `./.lumine/cli adapter install deepseek-harness`, authorize the profile change, run the returned `dsh plugin` command, and start a new session | Developer preview; do not use it as the only gate for high-risk actions |

Project Skills live only in `.agents/skills/`. Verify discovery, reading the body, hook execution and task completion separately. A bare Skill name cannot prove a project file was read. Implementations live in `.lumine/` with entry points in the directories the host discovers.

Reading needs only the project checkout and supported Node.js. On Windows run `node .lumine/wiki.mjs reader start`. An agent with an explicit current session identity can flag missing adapters via the root `AGENTS.md`. Hosts that load neither project rules nor Skills may give no reminder. Terminal commands require no host identity.

## Runtime environment

Follow the [Node support policy](../README.md#getting-started). Bash launchers and the Codex POSIX command can select `LUMINE_NODE` directly. Other inline commands and Codex `commandWindows` first start `node` on PATH, then select the absolute `LUMINE_NODE` executable. Select a supported binary explicitly for direct Node commands. Check desktop PATH in a fresh session. A failed Node preflight reports the environment problem without requesting continuation.

OpenCode embeds Harness Core in its own Runtime. Its API compatibility and actual host behavior need separate evidence. Bun's Node compatibility version is not evidence of execution under Node, and the Node command policy alone neither rejects nor certifies Bun. Static configuration, actual process compatibility, and host lifecycle verification are reported separately. Adoption and upgrades preserve business `package.json`, `.nvmrc`, dependencies, and user runtime configuration.

## The most important Hook difference: can the Agent check before stopping?

Most products can add engineering context when a session starts or a prompt is submitted. What matters most for long-running work is whether the host provides a pre-stop gate before the Agent actually becomes idle. This guide uses Stop Gate as a shared name for this class of pre-stop capability; it is not necessarily the event name used by each product.

These differences cannot be solved by renaming `.codex` to another product directory. Coding agents do not share one Hook standard: configuration paths, event names, timing, and return contracts differ. Some Hooks can block an action and return feedback to the Agent; others only receive a notification after the action has finished. Failure behavior may also be fail-closed or fail-open. A Lumine Harness Adapter can translate lifecycle capabilities that a host already exposes, but it cannot create a lifecycle point that the host does not provide.

A Stop Gate evaluates actual workspace diffs and the `./.lumine/cli verify` receipt before the turn ends, allowing clean turns to finish, requesting verification when code changed, or pausing for human review. A notification or audit event that fires after the turn has ended is not equivalent.

| Situation | Agent | Effect on the user |
| --- | --- | --- |
| Pre-stop gate whose host protocol lets the Adapter request continuation | Codex, Qoder, Trae | Incomplete long-running work can be checked before the Adapter asks the host to continue |
| Pre-stop gate with product-specific limits | Antigravity, DeepSeek Harness | Antigravity Hooks fail open on error or timeout, and Stop evaluates workspace diff fingerprints against the `./.lumine/cli verify` receipt while skipping canceled, errored, or non-idle stops; DeepSeek Harness remains a developer preview |
| No equivalent pre-stop gate | OpenCode | The core workflow and project assets remain usable, but premature stopping cannot be blocked; a person starts the next turn |

OpenCode's `session.idle` event fires after the Agent has already become idle. The Lumine Harness OpenCode Adapter uses it only for post-turn audit; it is not a Stop Gate and cannot reliably re-enter the current task automatically.

## Check that the setup is active

After completing the setup step above, start a new session from the Harness root and ask:

```text
Check whether Lumine Harness is active in the current Agent.
```

The result should tell you:

- whether you can start now;
- which one-time setup step remains;
- which product limitation changes how you work;
- what to do next.

This check is read-only. It does not change business code or project documents.

If the result says that it cannot identify the current Agent:

1. confirm that this is a new session started from the Harness root;
2. if identification still fails, ask the Agent to run `./.lumine/cli adapter check <product>`, replacing `<product>` with the current product ID;
3. remember that an explicit product check confirms project configuration and known limitations, not that the current session actually ran its Hooks.

When the result says you can start, give the Agent the first real requirement. If setup is still incomplete, follow the returned steps and check again in a new session.

Skill discovery and Hooks affect automation, not the responsibilities of Spec, Plan, Wiki, and evidence. The four everyday capabilities are lumine-plan, lumine-run, lumine-knowledge, and lumine-design; checks are Runtime tools. Verification-only tasks may finish with failing findings without automatically becoming repairs.

Most users can stop here. If you maintain an Adapter or need to investigate a product protocol, see [Adapter diagnostics and release checks](adapter-verification.md).

## Official capability references

- [Codex Skills](https://developers.openai.com/codex/skills/) and [Hooks](https://developers.openai.com/codex/hooks/)
- [Antigravity Skills](https://antigravity.google/docs/skills) and [Antigravity Hooks](https://antigravity.google/docs/hooks)
- Qoder [CN workbench](https://docs.qoder.cn/qoder/hooks), [CN IDE](https://docs.qoder.cn/user-guide/skills), [CN CLI](https://docs.qoder.cn/cli/hooks) and [international CLI](https://docs.qoder.com/cli/hooks). [CN CLI rules](https://docs.qoder.cn/cli/memory) use `~/.qoder-cn/AGENTS.md`, [international CLI rules](https://docs.qoder.com/cli/memory) use `~/.qoder/AGENTS.md`. CN workbench also supports user `~/.qoder-cn/settings.json` and personal project `.qoder/settings.local.json`. Merge shared project settings only. Check nested rules, duplicate hooks and disabled settings by entry point. CLI `command` and `args` support alone cannot verify other hosts.
- [Trae Skills](https://docs.trae.cn/ide_skills) and [Trae Hooks](https://docs.trae.cn/ide_automate-actions-with-hooks)
- [OpenCode Skills](https://opencode.ai/docs/skills/), [OpenCode Plugins](https://opencode.ai/docs/plugins/), and the [pre-stop event proposal](https://github.com/anomalyco/opencode/issues/16626)
- [DeepSeek Harness releases](https://github.com/deepseek-ai/deepseek-harness/releases) and [hook bridge](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/experimental/hooks-codex/README.md). Check project Skills, bridge and target profile versions separately. Personal plugin changes require separate permission.

## Verification scope for this refactor

For v4.5.0 on macOS, Qoder CLI 1.2.5 listed four project Skills. Unauthenticated runs did not verify chats, rule precedence or real hooks. OpenCode 1.19.6 with local simulated model responses discovered four Skills, loaded the `.js` plugin, invoked all four project Skills and recorded an idle event. DeepSeek Harness 0.3.0-rc.5 is the bridge target. No personal profile was changed. Installed Antigravity 2.43.0, Trae CN 3.4.39 and Qoder CN 0.6.11 versions only identify the environment. See [verification records](plans/阅读器随仓交付与宿主适配/validation/README.md).

## Stateless stop gate & passive host observation

A pre-stop event must actually reach the adapter for the gate to compare the workspace fingerprint with a `verify` receipt. It reminds once per fingerprint. OpenCode `session.idle` is audit-only. Observations live in `.lumine/local/runtime/observations/<product>.json`. Routine upgrades check managed files, selection and entries before finalizing. Report live runs, untested capabilities and manual steps by product. First adoption, legacy conversions and existing proposals retain their evidence requirements.
