# Lumine Harness

English | [简体中文](README.zh-CN.md) | **v3.10.0** | [![skills.sh](https://skills.sh/b/1uckyneo/lumine-harness)](https://skills.sh/1uckyneo/lumine-harness)

Lumine Harness helps you work with a coding agent. Revise requirements, try a prototype and agree on the scope before coding starts. After a change, see what it affects, which checks passed and what still needs your review.

Plans, tasks and project knowledge live in Markdown alongside the code. When someone takes over or starts a new session, they can see why the team made a decision.

[Getting started](#getting-started) | [Working with an agent](#working-with-an-agent) | [Lumine Reader](#lumine-reader) | [Versions and upgrades](#versions-and-upgrades)

## Getting started

Use a stable release of **Node.js 22.18.0 or later**. If your application uses a different version, set `LUMINE_NODE` to the absolute path of a supported Node executable for Lumine. [Runtime requirements](docs/adapter-compatibility.md#runtime-environment)

### 1. Install in a terminal

Choose one source. Installing the global `lumine-harness` Skill does not touch your project.

**GitHub**

```bash
npx skills add 1uckyneo/lumine-harness -g
```

**Gitee (recommended in mainland China)**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git -g
```

### 2. Set up your project

In your coding agent, open an empty directory for a new project or the root of an existing repository. For multiple repositories, open their common parent directory. The parent can be outside Git.

Send this message in chat.

> Use lumine-harness to inspect this project. Write the docs in English. Show me which files you would create, replace, keep and back up, and how I could undo the changes. Wait for my approval before editing.

The agent inspects the project and prepares a Migration Proposal. Check how it preserves your existing standards, which files have conflicts and whether your coding tool needs extra setup. **The agent changes project files only after you approve the proposal.**

Once setup is complete, open `docs/README.md` to find project knowledge and plans. For an example, explore [Lumine Harness’s own Wiki (Chinese)](docs/repowiki/README.md).

## Working with an agent

Describe your goal and how far you want to go today.

> I want people to be able to join a waitlist when an event is full. Help me work out the registration rules. What decisions do you need from me? Hold off on coding.

Revise the spec as needed, try a prototype if there are interaction decisions, then ask the agent to break the work into tasks. Once you approve implementation, the agent works through those tasks, records verification results and updates the Wiki with lasting decisions.

When someone cancels, who gets the spot, and for how long? The [Lumine Collaboration Guide](skills/lumine-harness/references/en/collaboration-guide.md) follows those decisions through spec revisions, prototype review, planning and acceptance.

The agent selects `lumine-plan`, `lumine-design`, `lumine-run` and `lumine-knowledge` as needed. You can also use [Open Artifacts](https://open-artifacts.ai/) for design. [Skill roles and file locations (Chinese)](docs/repowiki/architecture/Skill体系与工作流.md)

## Lumine Reader

Run this command from the project root and open the local URL it prints.

```bash
./.lumine/cli wiki reader start
```

- **RepoWiki** lets you search articles, explore diagrams and inspect source code.
- **Project Plans** lets you review specs, try prototypes and track tasks and acceptance.
- **Change Lens** shows which articles a code change may affect.

For offline reading, export from the top right of the reader, extract the ZIP and open `index.html`. [Reader commands (Chinese)](docs/repowiki/guides/常用指令与阅读器.md)

## Versions and upgrades

Run `./.lumine/cli version` at the project root to see the project version and any global Skill version detected locally. Add `--json` for structured output. This command reads local files only and does not check for new releases online.

Update the global Skill using the command for your original source.

**GitHub**

```bash
npx skills update lumine-harness -g -y
```

**Gitee**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git -g -y
```

**Upgrade each existing project separately.** Ask the agent to inspect the project and propose an upgrade. Check local edits and backups before approving it. Check the version again afterwards. If the reader is running, run `./.lumine/cli wiki reader restart` and refresh the page.

Automation varies by host. The agent reports configuration presence, static checks, and actual host operation separately.

[Host compatibility](docs/adapter-compatibility.md) | [Changelog](CHANGELOG.md) | [Maintainer notes (Chinese)](AGENTS.md) | [MIT license](LICENSE)
