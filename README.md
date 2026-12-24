# Lumine Harness

English | [简体中文](README.zh-CN.md) | **v4.5.1** | [![skills.sh](https://skills.sh/b/1uckyneo/lumine-harness)](https://skills.sh/1uckyneo/lumine-harness)

Lumine Harness is a **project-level engineering workflow framework for humans and coding agents**. As AI writes code faster than people can review it line by line, three problems become harder to solve. Teams need to **agree on requirements and architecture before coding, assess the impact of changes quickly, and keep project knowledge and decisions in sync with the code**.

Whether you use Codex, Antigravity, Trae, Qoder, OpenCode, or DeepSeek Harness, Lumine keeps your specs, prototypes, phased task plans, and verification gates in the repository. RepoWiki records how the project works and why the team made key decisions in plain Markdown. Anyone picking up the work in a new session can see where things stand.

The bundled **Lumine Reader** (also called RepoWiki Reader) has three views — RepoWiki, Project Plans, and Change Lens. It runs locally without extra dependencies and supports offline reading.

**Clarify specs (`specs/`) → Review designs and try prototypes as needed (`design/`) → Plan tasks (`tasks/`) → Build and review → Verify and update RepoWiki → Sign off and archive**

[Getting started](#getting-started) | [Working with an agent](#working-with-an-agent) | [Files and Skills](#project-files-and-skill-roles) | [Lumine Reader](#lumine-reader) | [Versions and upgrades](#versions-and-upgrades) | [Collaboration guide](#walkthrough-and-project-examples)

## Getting started

Use a stable release of **Node.js 22.18.0 or later**. If your application uses a different version, set `LUMINE_NODE` to the absolute path of a supported Node executable for the Lumine CLI and external Hooks. [Runtime requirements](docs/adapter-compatibility.md#runtime-environment)

### 1. Install in a terminal

Choose one source. Keep `--skill lumine-harness` to install just one global Skill. This step does not touch your project. The package includes templates for four daily Skills. Project setup creates their entries in `.agents/skills/` for your agent to use.

**GitHub (skills.sh)**

```bash
npx skills add 1uckyneo/lumine-harness --skill lumine-harness -g
```

**Gitee (recommended in mainland China, no GitHub access required)**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git --skill lumine-harness -g
```

### 2. Set up your project

In your coding agent, open an empty directory for a new project or the root of an existing repository. If your frontend and backend live in separate repositories, open their common parent directory. The parent can be outside Git.

Send this message in chat.

> Use lumine-harness to inspect this project. Write the docs in English. Show me which files you would create, replace, keep and back up, and how I could undo the changes. Wait for my approval before editing.

The agent inspects your project and prepares a Migration Proposal. Check the documentation language and the adapters for your coding tools. Review how the proposal handles existing conventions, file conflicts, and any manual setup.

If the agent finds existing test or build commands, it can suggest which ones to include in `verify.commands`. If it detects a frontend, backend, or worker, it can also offer to generate a `dev-servers` Skill to manage those local services.

**The agent changes project files only after you approve the proposal.** Setup creates `lumine-plan`, `lumine-design`, `lumine-run`, and `lumine-knowledge` in `.agents/skills/` in the project’s language. These Skills upgrade with the project so the team can share the same version.

After setup, open `docs/README.md` to find project knowledge and plans. The agent also adds the Lumine Collaboration Guide to RepoWiki in the project’s language. Start there to see what each Skill does, which files you can edit, and how to check the results in the reader. [Setup, upgrades, and recovery (Chinese)](docs/repowiki/architecture/接入升级与迁移机制.md)

## Working with an agent

You can go from the first idea to final acceptance in one conversation. **You don’t need to memorize paths, commands, or Skill names.** Tell the agent what you want to do and how far to go. It uses your request and the current state of the project to select a Skill. If you only want to talk things through, it leaves the files alone.

### 1. Start with what you have

**You have lots of ideas and haven’t settled on a first release**

> I want a travel journal that works offline and syncs when I get back. I’d also like to write with my travel companions and share selected pages with friends. I’ll send several messages. Wait until I’m done, then help me sort through the ideas. Just discuss them for now. Don’t create any files.

The agent waits until you finish, identifies which decisions depend on each other, then groups related questions. For example, whether two people can edit the same page offline affects how you handle conflicts during sync. You can decide who gets to edit in the first release and come back to sharing later.

**You know some of the rules**

> I want to export orders to Excel. Members can export their own orders, and managers can export orders from their department. I’m not sure what to do with more than 10,000 rows. Check the current code, flesh out the proposal, and ask me about the open decisions.

The agent checks how permissions work in the code and any available project docs, then identifies the decisions that need your input.

**You have a one-line request and want a full draft**

> I’d like an audit log for user actions. Draft a complete proposal based on the current project, and we’ll work through the details together.

The agent looks at the architecture and what it can reuse, then covers typical scenarios, edge cases, and implementation options. If you have no code or technology choices yet, start with who will use the feature, what they need to do, and how you’ll know it works.

**You have a draft or meeting notes**

> Read `docs/references/approval-draft.md` and the attached `approval-meeting-notes.md`. Compare both with the current implementation and flag any conflicts or missing details. Leave the originals alone.

Replace the example path and attachment name with your own. You can also point to files outside the repository. The agent keeps the originals intact and records agreed rules in the specs when you ask it to write up the plan. Absolute paths to local files outside the project stay out of shared docs.

### 2. Discuss and revise the specs

Back to the order export. Suppose a manager oversees two departments. Can they export both departments’ orders in a single file? Lumine’s [built-in grilling process](skills/lumine-harness/assets/skills/lumine-plan/vendor/grilling/INSTRUCTIONS.md) helps the agent prioritize decisions that affect scope or acceptance criteria and explain the tradeoffs. At any point, you can say “Let’s focus on permissions,” “List all open questions,” or “Ask me one at a time.”

> Let’s settle one rule. The manager selects one department per export. Leave the row limit open. Add the rule to the spec and hold off on coding.

The row limit stays open. You can pick it up later.

> Allow exactly 10,000 rows. Even one row over the limit should prompt the user to narrow the filters. Don’t silently export the first 10,000. Add both cases and their acceptance criteria to the spec.

Revise the specs as often as needed. You can edit the files in `specs/` yourself and ask the agent to reread them. When a decision changes, the agent checks the affected specs, acceptance criteria, existing prototypes, and tasks against the new rule. **Approving one rule settles only that rule.** Before development, confirm the latest scope, key rules, technical choices, and acceptance criteria, and say when to start.

### 3. Design screens and try prototypes with the same agent

Continue the conversation with the same agent. You can design a whole site, a single screen, or just one interaction. Reuse an existing design system if you have one. For a new site, you can choose a tool to establish shared colors, typography, spacing, and components.

> Use Open Artifacts to create a design system for the travel journal. Apply it to the entry list and detail page so I can compare them side by side. Hold off on application code.

For the order export feature we discussed earlier, you might want to compare two ways to complete the same task.

> Design two clickable versions of the export flow. In one, export directly from the list. In the other, let managers confirm the department and row count first. I want to try choosing the wrong department, getting no results, and exceeding the limit.

The agent tells you where to view the design and what you can try. If you use [Open Artifacts](https://open-artifacts.ai/), you can keep editing your design there. In Lumine Reader, **Project Plans → Design Preview** lists projects shared with the plan and their readable files. To try interactions directly in the reader, ask the agent to create or export a standalone offline HTML prototype in `design/`.

If you already have a frontend, you can also preview the design **in the app itself**.

> Build the export page using our components and theme. Use mock data and leave the API disconnected for now.

Once the app is running, open the registered page from **Design Preview**. The agent needs your explicit permission to connect real APIs and data.

For a button color change, ask the agent to adjust the design. If you decide that managers must confirm the department and row count before exporting, the agent records the rule, screen states, and preview link in `specs/` and updates the affected acceptance criteria and existing tasks. **Approving a design alone does not authorize implementation.**

### 4. Review tasks and decide when to start

For complex, cross-module, or high-risk changes, you’ll usually review the specs, any relevant designs, and the tasks separately.

| What you can say | What the agent does |
| --- | --- |
| “I approve the spec. Show me which files need to change, in what order, and how you’ll check each step. Wait for me to review the list.” | Breaks the work down in `tasks/`, records dependencies, file changes, and checks, then waits for feedback. |
| “Do the permission checks and tests first. Move the export page to a later step.” | Updates the order and dependencies so you can review the revised plan. |
| “I’ve reviewed the proposal and prototype. Go ahead and build this version.” | Records the tasks, then starts implementation if no new risks emerge. If the scope needs to grow or a new risk appears, it checks with you first. |

### 5. Review the changes, verify the result, and archive after sign-off

If the change affects the UI, the agent reviews the interface and retests fixes before code review. For the order export, the UI reviewer switches departments as a manager and checks the selected department and order count. The code reviewer follows the request to the server and checks that it enforces permissions even if someone changes the request parameters.

Both reviews prefer a read-only agent who did not implement the changes. The implementing agent handles fixes and discloses any self-review or gaps in runtime testing. **You don’t need to approve anything between reviews.**

<details>
<summary>See how review, fixes, and retesting fit together</summary>

```mermaid
flowchart TD
    A[Implement and run initial checks] --> B{Does the UI change?}
    B -->|Yes| C[Review the working UI]
    C --> D{UI issues?}
    D -->|Yes| E[Fix and retest affected screens]
    E --> D
    D -->|No| F[Review the code]
    B -->|No| F
    F --> G{Code issues?}
    G -->|Yes| H[Fix and retest]
    H --> I{Does the fix affect the UI?}
    I -->|Yes| J[Recheck the UI and resolve issues]
    I -->|No| K[Review the new changes]
    J --> K
    K --> G
    G -->|No| L[Verify the final result and update RepoWiki]
    L --> M[Sign off per item or all at once]
```

</details>

The agent uses Change Lens to check affected docs, updates lasting project knowledge, and records automated checks, runtime observations, documentation updates, and human acceptance separately in `validation/`, with reports or screenshots. It runs `./.lumine/cli verify` after the last change before delivery.

> After a manager switches departments, does the export still contain orders from the previous department? Show me what the tests covered, which files you actually exported, and what I still need to check.

**Only you decide what to accept.** You can sign off all at once or over several turns.

> Department switching and export permissions both passed my checks. I haven’t tried exporting more than 10,000 rows yet.

The agent records only your explicit decisions and preserves other items and actual test results. You can also edit `validation/README.md` directly. Set human acceptance to `approved` and record what you accepted in the evidence cell of the same row, for example “Approved by user, exports include only the newly selected department’s orders.” If you only change the status, `./.lumine/cli plan check` flags the missing sign-off evidence.

> The exports look right. I approve this change. Update RepoWiki and archive the plan.

Once your individual decisions cover the full delivery, you don’t need to sign off again. Before archiving, the agent checks that RepoWiki captures the relevant behavior and business rules in `features/`, architecture and data flows in `architecture/`, key decisions in `decisions/`, and instructions in `guides/`. Once all items are accepted and any conflicting records are resolved, the agent moves the plan to `docs/plans/archive/`.

### 6. Make a small fix, investigate a problem, or resume work

Small, well-defined fixes, questions, and read-only investigations don’t need a new plan. For small fixes, the agent reports review and verification results directly in its handoff. In a new session, the agent can reread the latest specs, tasks, and code changes to pick up open questions. Bring along any decisions that exist only in the previous chat.

| Goal | What you can say |
| --- | --- |
| Take over a project | Trace the request from the Export button on the list page to the server. Show me where permissions are checked. |
| Investigate only | Login returns HTTP 500. Find the cause and show me the relevant code. Don’t edit anything yet. |
| Assess a refactor | Three places use similar filters. Compare their behavior and test coverage before recommending what to combine. |
| Make a small fix | Change the “Export” button label to “Export report”. Leave everything else alone and run the tests. |
| Resume work | Let’s pick up the department export feature. Tell me where we left off and what’s still open. |

### Walkthrough and project examples

The [Lumine Collaboration Guide](skills/lumine-harness/references/en/collaboration-guide.md) walks through planning an offline travel journal from scratch and adding transfers between warehouses to an existing inventory system. Follow the conversations to see how one decision changes the specs, prototypes, tasks, and acceptance criteria. See [Stage handoff and confirmation](skills/lumine-harness/assets/locales/en/skills/lumine-plan/references/stage-handoff.md) for when the agent waits for approval.

Both examples from this repository are in Chinese.

- **The v4 upgrade** shows how the team broke the [upgrade plan](docs/plans/四版升级与验证/specs/README.md) into [22 tasks](docs/plans/四版升级与验证/tasks/01-升级与验证实施任务.md). The [verification records](docs/plans/四版升级与验证/validation/README.md) cover independent UI and code reviews, fixes, and retesting. They distinguish technical checks from human sign-off.
- **The archived v3 Reader project** shows a complete delivery. Follow the [plan overview](docs/plans/archive/lumine-workbench-v3/specs/README.md), [reader prototype](docs/plans/archive/lumine-workbench-v3/design/01-workbench-overview.html), [Change Lens prototype](docs/plans/archive/lumine-workbench-v3/design/02-change-lens-drawer.html), [phased tasks](docs/plans/archive/lumine-workbench-v3/tasks/01-阅读器与减重任务.md), and [acceptance records and screenshots](docs/plans/archive/lumine-workbench-v3/validation/README.md). For current behavior, see the [RepoWiki feature guide](docs/repowiki/features/阅读器与规划闭环.md).

## Project files and Skill roles

Open `docs/README.md` to find project knowledge, active plans, archived plans, and shared references. For a working example, explore [the Lumine Harness RepoWiki (Chinese)](docs/repowiki/README.md).

```text
docs/
├── README.md                 # Project documentation index
├── references/               # Optional. If present, document sources, uses, and access limits in README.md
├── repowiki/                 # Current project knowledge in plain Markdown
│   ├── README.md             # Project overview, architecture diagram, and reading guide
│   ├── features/             # Current features and business rules
│   ├── architecture/         # System architecture, module relationships, and data flows
│   ├── decisions/            # Technology choices and architecture decision records (ADRs)
│   └── guides/               # Development, collaboration, operations, and engineering standards
└── plans/                    # One directory per plan
    ├── README.md             # Active plans overview
    ├── <plan-name>/
    │   ├── specs/            # README.md links to individual module specs
    │   ├── design/           # Add README.md with the first prototype, design project, or in-app preview
    │   ├── tasks/            # README.md links to task files. Keep checkboxes in those files
    │   └── validation/       # README.md summarizes acceptance, with reports, screenshots, or logs
    └── archive/              # Add README.md the first time you archive a plan
```

Projects using `zh-CN` default to Simplified Chinese filenames for new RepoWiki articles, keeping `README.md` and necessary technical names intact.

The agent selects from four everyday Skills.

| Task | Skill | What the agent does |
| --- | --- | --- |
| Discuss requirements and plan tasks | `lumine-plan` | Clarifies rules, models the domain and its relationships, and writes `specs/` and phased `tasks/`. |
| Design a site, screen, or interaction | `lumine-design` | Creates or reuses a design system, designs screens and prototypes, organizes links to design projects, HTML prototypes, or in-app previews in `design/`, and records agreed behavior in the specs. |
| Implement, investigate, review, and verify | `lumine-run` | Works within the approved scope, coordinates UI and code reviews, fixes and retests changes, runs `./.lumine/cli verify`, and records verification results and your decisions separately. |
| Read and maintain project knowledge | `lumine-knowledge` | Maintains `docs/repowiki/`, checks and documents current behavior, checks change impact, and manages or exports the reader. |

Projects with local services can also opt into `dev-servers`. The agent generates it during setup only when the project has services to manage. [Skill roles and workflow (Chinese)](docs/repowiki/architecture/Skill体系与工作流.md)

## Lumine Reader

Ask the agent to “Start Lumine Reader” or run the following command from the project root and open the local URL it prints.

```bash
./.lumine/cli wiki reader start
```

Replace `start` with `status`, `restart`, or `stop` to check, restart, or stop the reader. Use `./.lumine/cli wiki serve` to run it in the foreground.

**Just cloned a project?** Adoption and upgrades from v4.5.0 include the reader, scripts and offline fonts in `.lumine/wiki-reader/`. Commit that directory with the project. To read, use stable Node.js 22.18.0 or later. No global Skill, host hook, application dependencies or online installation are required. On Windows run `node .lumine/wiki.mjs reader start` from the project root. Substitute `reader status`, `reader restart`, `reader stop`, `serve` or `export --offline --out "new folder"` for `reader start` as needed. If `.lumine/root.json` specifies a custom `runtime` path, use `wiki.mjs` in that directory. Full project checks still require the project's toolchain.

For `READER_LISTEN_DENIED`, ask the agent to request permission to listen on `127.0.0.1` through its host, or retry the same command in an authorized local terminal. For `READER_PORT_CONFLICT`, append `--port 0` to let the system choose a free port.

If files are missing or mismatched, compare the checkout with the current commit and preserve local edits. Ask the maintainer to commit missing files or upgrade older projects that use external assets. You can read `docs/repowiki/` directly in the meantime. Starting the reader never installs a global Skill or edits personal settings. If the agent flags a missing host adapter, the maintainer can add it while keeping existing selections. Reading still works.

### RepoWiki

Start with the overview for the stack and runtime requirements. When a current article in the reading order explicitly declares the tech stack topic, the home page links to it. Ask the agent to trace an action to where data is stored, who can access it and how to restore it. “Knowledge maintenance” distinguishes topic declarations from possible matches. Check the plan for acceptance results.

Search articles, explore architecture diagrams, and inspect code. Follow a `source://path#symbol` link to open the relevant code in the source drawer. Lumine keeps file and symbol fingerprints in `.lumine/wiki.lock.json`. Run `./.lumine/cli wiki audit` to check documentation coverage, links, and source references. Treat length and diagram warnings as prompts to review the page at reading size.

- **Mermaid diagrams** work offline. Flowcharts favor straight lines and short right-angle routes around labels and group titles. Scroll wide diagrams within the page or open the larger view. Use curves where they make branches or loops easier to follow. Zoom in to highlight nodes step by step.
- **Built-in views** use `yaml lumine` for code maps, decision cards, and other structured content.
- **Custom interactions** use `html lumine` for embedded demos that open by default. Plain `yaml` and `html` blocks display source code. The reader still supports `lumine-view` and `lumine-html` in existing docs.

### Project Plans

Choose **Active** or **Archived** to see the group’s **Overview**. Each card on the left shows only the title and status. Opening a plan or following a direct link hides the list and gives the details the full available width. Choose **Back to overview** to return to the same group.

**Specs**, **Design Preview**, **Tasks**, and **Acceptance** each open their own overview when available. Jump from a spec to an HTML prototype, view it full screen, and return to your place. Check task progress and inspect verification records and screenshots.

The order of relative links in each `README.md` sets the reading order. Use `## Plan Index` for both groups and `## Spec Index`, `## Design Index`, `## Task Index`, and `## Validation Index` within a plan.

Put the links in lists or tables. Other sections do not affect the order. Unlisted items remain accessible. `./.lumine/cli plan check` warns about duplicate, broken, and out-of-scope links. These warnings alone do not fail the check.

### Change Lens

Inspect uncommitted edits or the last one or five Git commits. The last-pull view compares `ORIG_HEAD..HEAD` when `ORIG_HEAD` exists and differs from `HEAD`. Other Git operations can update `ORIG_HEAD`, so check the commit range before drawing conclusions. See which exported functions, types, and other symbols changed and which RepoWiki pages need review.

### Offline reading and export

Say “Export an offline copy of Lumine Reader” or “Export an offline copy of RepoWiki Reader”. By default, the agent saves it in a new folder in Downloads. In the running reader, you can also select **Export offline reader** at the top right and extract the ZIP. **Keep the folder intact and double-click `index.html` to read and search.** Offline reading requires no Node.js installation or local server.

> [!TIP]
> Use “Lumine Reader” or “RepoWiki Reader” when asking the agent to manage or export the reader. This avoids confusion with a knowledge base in your own application.

To export from the terminal, choose a new directory. **The export includes readable source code referenced by the docs by default.** Review the contents before sharing, or add `--no-sources` to omit that source code.

```bash
./.lumine/cli wiki export --offline --out reader-offline
```

For a static site served over HTTP, run `./.lumine/cli wiki export --out dist`. [More reader commands (Chinese)](docs/repowiki/guides/常用指令与阅读器.md)

Before sharing, check `export-files.json` against the exported pages, source excerpts and attachments. Visible Markdown and HTML may be included even when ignored by Git. Source excerpts still respect exclusions and Git ignore rules. Use `--no-sources` to omit them.

## Versions and upgrades

### Check versions and update the global Skill

Since v3.8.0, you can run `./.lumine/cli version` at the project root to see the project version and any global Skill version detected locally. Add `--json` for scripts. The command reads local files only and does not check for new releases online. On older projects without this command, check `distributionVersion` in `.lumine/root.json`.

Update the global Skill using the command for your original source.

**GitHub**

```bash
npx skills update lumine-harness -g -y
```

**Gitee (reinstall directly without the GitHub API)**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git --skill lumine-harness -g -y
```

### Upgrade each project

**After updating the global Skill, upgrade each project separately.** Ask the agent to check the version and propose an upgrade. Upgrades preserve the existing RepoWiki and recovery records. If manual edits conflict with an update, keep the originals, review the differences and planned backups, and agree on a resolution before applying it. Check the version again afterwards.

The installer updates managed project Skills and writing instructions. The agent merges the new Lumine Collaboration Guide into RepoWiki separately, preserving manual edits. Open the guide from `docs/README.md` after the upgrade to check the contents and links.

If the reader is running, run `./.lumine/cli wiki reader restart` and open the address it returns. Offline copies keep the content and layout from the time of export. Export a fresh copy to a new directory after upgrading.

### Migration notes for older versions

**Check CI when moving from v3 to v4.** A generic placeholder match now produces a warning. A CI job that relied on that match alone for a nonzero exit may start passing. The upgrade leaves your CI configuration unchanged.

- If you run `check taste <path>` directly, run your required lint or tests in a separate CI step. This command does not run `verify.commands`. Unreadable targets still fail.
- If you run `verify`, put required checks in `verify.commands`. Failures still fail verification. With `--skip-commands`, configured commands are marked `skipped` and the result cannot serve as full verification.

**If you’re upgrading from before v3.9.0, also check the documentation index files.** Ask the agent to check each directory under `docs/`. The reader recognizes only `README.md` and ignores `index.md`, including its tasks and acceptance records. Preserve originals and site homepages, merge unique content into the corresponding `README.md`, repair links, and add missing plan overviews.

## Supported agents and compatibility

Codex, Antigravity, Trae, Qoder, OpenCode, and DeepSeek Harness share the project rules and four everyday Skills. Automation varies by host.

- **Trae** requires you to enable project instructions, shared Skills, and Hooks first.
- **OpenCode** has no equivalent pre-stop check. If work remains, you need to start another turn.
- **DeepSeek Harness** is a developer preview and requires separate authorization and plugin installation.

Lumine records runtime observations automatically when the host triggers a Hook. The agent reports configuration presence, static checks, and actual host operation separately. [Host setup and limitations](docs/adapter-compatibility.md)

[Changelog](CHANGELOG.md) | [Project docs index (Chinese)](docs/README.md) | [Maintainer guide (Chinese)](AGENTS.md) | [Anti-bloat design charter (Chinese)](docs/repowiki/guides/架构演进与反膨胀宪章.md) | [MIT license](LICENSE)
