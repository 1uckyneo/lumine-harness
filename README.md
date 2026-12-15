# Lumine Harness

English | [简体中文](README.zh-CN.md) | **v3.9.1** | [![skills.sh](https://skills.sh/b/1uckyneo/lumine-harness)](https://skills.sh/1uckyneo/lumine-harness)

Lumine Harness is a **project-level engineering workflow framework for humans and coding agents**. As AI writes code faster than humans can inspect line by line, it solves three core bottlenecks: **aligning specs and architecture before coding, reviewing change impact quickly after edits, and keeping living project knowledge in sync with the codebase**. Across Codex, Antigravity, Trae, Qoder, OpenCode, and DeepSeek Harness, it keeps 100% pure-Markdown RepoWiki docs, pre-code specs and prototypes, phased task blueprints, and objective verification gates inside your repository—paired with a zero-dependency offline **Lumine Reader** (also called RepoWiki Reader) where you can switch between RepoWiki, Project Plans and Change Lens.

**Clarify Specs (`specs/`) → Optional Design (`design/`, written back to `specs/`) → Task Blueprints (`tasks/`) → Build, Verify & Promote to RepoWiki**

[How you actually use it in chat](#how-you-actually-use-it-in-chat) | [Where files live](#where-files-live--the-4-everyday-skills) | [Lumine Reader](#lumine-reader) | [Getting started](#getting-started) | [Read the Collaboration Guide (in Chinese)](docs/repowiki/guides/Lumine协作开发指南.md)

## How you actually use it in chat

Once a project is adopted, **you do not need to memorize folder paths (`docs/plans/`, `specs/`, `tasks/`), CLI flags, or Skill names**. Just talk naturally in a single ongoing conversation—the agent reads conversation intent and project stage to pick the right Skill and file locations autonomously.

### 1. Three real ways a feature starts

Start with whatever you already have—no rigid prompt template required:

- **Share rough ideas and partial business rules directly in chat**:
  > “I want to add department-scoped Excel export to the orders list—regular members export only their own rows, managers export their department, and I’m still unsure how to handle 10k+ rows. Check the current code, fill in what I’m missing, and ask me about open decisions.”
  The agent inspects existing code and RepoWiki, uses bundled **grilling** to resolve key ambiguities, and writes settled rules plus open questions into `specs/` as the conversation converges (if you just want to brainstorm without creating files yet, simply say so).
- **Give a brief one-line request and ask for a full proposal**:
  > “Add an audit log feature—draft a complete product proposal based on our current architecture, then let’s discuss edge cases.”
  The agent studies the codebase, drafts scenarios, edge cases, and technical choices, and uses **grilling** to walk you through key trade-offs.
- **Point to existing rough drafts (inside or outside the repository)**:
  > “I drafted initial notes in `docs/references/approval-draft.md` (or local file paths outside the repo). Read them, compare against our existing code, and let’s work out the real product design and conflicts.”
  The agent reads every draft, surfaces conflicts and missing pieces against the codebase, and distills confirmed rules into `specs/`. Source drafts stay untouched, and external machine-local paths are never written into shared repository docs.

### 2. Moving smoothly from discussion to prototypes, coding, and sign-off

- **Preview UI before coding (when needed)**: Ask “Give me two prototype options for this settings screen to compare interactions” or “Build an in-place screen with our real components and mock data so I can click through empty and error states.” The agent automatically loads `lumine-design` to build offline multi-board HTML prototypes, [Open Artifacts](https://github.com/openartifactsai/open-artifacts) folders, or in-place frontend screens, then writes finalized links and decisions back into `specs/` for one-click preview inside **Lumine Reader**.
- **Flexible stage handoff (guarded without feeling stiff)**:
  - For complex, cross-module, or high-risk work: say “Specs look good—list which files need changes and how you’ll phase it,” and review the file-level `tasks/` blueprint before coding begins.
  - When scope is clear and you already reviewed the spec/prototype and say “Looks good, go ahead and build it”: the agent records concise `tasks/` blueprints for tracking and, if decomposition reveals no unexpected risk, **transitions straight into implementation** without forcing an extra confirmation turn.
- **Objective verification & clean close-out**: After editing code, the agent runs `./.lumine/cli verify` and Change Lens to check affected RepoWiki pages and stores test/screenshot evidence under `validation/`. **AI never self-approves human acceptance.** Once you verify it yourself and say “Tested and looks good—sync docs and archive this,” the agent promotes lasting capabilities into `docs/repowiki/features/` and archives the plan package.
- **Scoped fixes, read-only diagnosis & resuming across sessions**:
  - Diagnosis only: “Login returns 500—find the root cause with code evidence, don’t edit anything yet.”
  - Small scoped fix: “Rename the export button label to ‘Export Report’ and run tests.” (skips plan packages completely)
  - Resume in a fresh session: “Continue the department export feature and show me where we left off.”

See the full walkthrough in [Collaboration Guide (in Chinese)](docs/repowiki/guides/Lumine协作开发指南.md) and [Stage Handoff Guide](skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md).

Explore a live archived example in this repository: [Lumine v3 archived plan overview](docs/plans/archive/lumine-workbench-v3/specs/README.md), [multi-board HTML prototypes](docs/plans/archive/lumine-workbench-v3/design/01-workbench-overview.html), [task blueprint](docs/plans/archive/lumine-workbench-v3/tasks/01-阅读器与减重任务.md), [layered acceptance & live screenshot](docs/plans/archive/lumine-workbench-v3/validation/README.md), and the promoted feature doc in [RepoWiki features](docs/repowiki/features/阅读器与规划闭环.md) (in Chinese).

## Where files live & the 4 everyday Skills

Start at `docs/README.md` for project knowledge, plans and shared references. The agent chooses a Skill for each task.

```text
docs/
├── README.md                              # Documentation entry point
├── references/                            # Optional. If present, document sources, uses and access limits in README.md
├── repowiki/                              # 100% pure-Markdown living truth (always synced with code)
│   ├── README.md                          # System overview, context diagram & reading map
│   ├── features/                          # Delivered product features promoted from completed plans
│   ├── architecture/                      # Architecture layers, modules & data flows
│   ├── decisions/                         # Key technical decisions (ADRs)
│   └── guides/                            # Development, collaboration, operations & standards guides
└── plans/                                 # Unified 4-folder pre-coding plan packages (small fixes skip docs/plans/)
    ├── README.md                          # Overview for the Active group
    ├── <plan-name>/                       # One package per plan
    │   ├── specs/                         # README.md overview and module specs
    │   ├── design/                        # Add README.md with the first prototype, design project or in-place preview
    │   ├── tasks/                         # README.md links to task files. Keep checkboxes in the task files
    │   └── validation/                    # README.md for acceptance, plus reports, screenshots or logs
    └── archive/                           # Archived Plans. Add README.md after the first successful archive
```

| Stage / Need | Auto-selected Skill | Responsibility & Output |
| --- | --- | --- |
| Discussing requirements & tasks | `lumine-plan` | Synthesize rough chat rules, one-line requests, or draft files; Grill interviews; Domain Modeling; `specs/` & phased `tasks/` |
| UI & interaction previews | `lumine-design` | Offline multi-HTML prototypes, [Open Artifacts](https://github.com/openartifactsai/open-artifacts) folders, or in-place UI in `design/`, written back to `specs/` |
| Coding, fixes & verification | `lumine-run` | Execute approved plans or small fixes/read-only diagnosis, run `./.lumine/cli verify`, record layered acceptance in `validation/` |
| Living docs & Reader | `lumine-knowledge` | Maintain `docs/repowiki/`, promote delivered features to `features/`, run Change Lens, manage and export **Lumine Reader** |
| Local Services (opt-in) | `dev-servers` | Tailored per-project dev-server lifecycle Skill offered during adoption when local services are detected |

## Lumine Reader

To review docs, plans, prototypes, or the impact of a change, tell your agent “**Start Lumine Reader**” or run `./.lumine/cli wiki reader start`. You can also use `status | restart | stop` or run `wiki serve` in the foreground.

To read offline, say “**Export an offline copy of Lumine Reader**” or “**Export an offline copy of RepoWiki Reader**” to save a new folder in Downloads. You can also select **Export offline reader** at the top right of the live reader to download a ZIP, then extract it fully. Keep the folder intact and double-click `index.html` to read and search without installing Node.js or starting a server.

From the command line, use `./.lumine/cli wiki export --offline --out reader-offline` to choose a new folder. By default, the export includes available source code referenced by the docs. Add `--no-sources` to omit that code. For static HTTP hosting, keep using `./.lumine/cli wiki export --out dist`.

> [!TIP]
> Reader commands are the one place to use the explicit brand name **Lumine Reader** (or **RepoWiki Reader**), so generic business domain phrases like “knowledge base” are never hijacked. Every other development task works with plain natural language.

- **RepoWiki** uses plain Markdown, a `source://path#symbol` code drawer, and a single symbol lockfile (`.lumine/wiki.lock.json`). Offline **Mermaid** flowcharts favor straight lines and right-angle turns, with room around group titles. Curves are available where they make a path easier to follow. Highlight steps in the zoom dialog. Use `wiki audit` to check quality.
  - In new documents, use `yaml lumine` for structured views such as code maps and decision cards, and `html lumine` for interactive canvases that open by default. Plain `yaml` and `html` blocks display source code. The reader still accepts `lumine-view` and `lumine-html` for existing documents.
- In **Project Plans**, choose **Active** or **Archived** to see the group’s **Overview**. Each card on the left shows only the plan title and status. Selecting a plan or following a direct link hides the list and opens the details in the full space available. Choose **Back to overview** to return to the same group.
  - Specs, Design Preview, Tasks and Acceptance each open their own overview when available. View prototypes full screen and return to your place, track task progress and inspect verification receipts and screenshots.
  - Set reading order with relative links in lists or tables under `## Plan Index` in both groups and under `## Spec Index`, `## Design Index`, `## Task Index` and `## Validation Index` inside a plan. Write the rest of each overview freely. Unlisted items remain accessible. `./.lumine/cli plan check` warns about duplicate, broken and out-of-scope index links. These warnings alone do not fail the check.
- **Change Lens**: inspect uncommitted edits, the last `git pull` (`ORIG_HEAD..HEAD`), or the last 1 / 5 Git commits—mapping changed symbols directly to affected RepoWiki pages. Reader assets are shared externally from the installed Skill package by default to keep target repositories lean.

## Getting started

Lumine requires a stable release of **Node.js 22.18.0 or later**. Your application can keep its own Node version by setting `LUMINE_NODE` to a supported Node executable path. [Runtime & host compatibility](docs/adapter-compatibility.md#runtime-environment)

### 1. Install the setup skill

Choose either source in your terminal to install the same `lumine-harness` skill (this does not touch your project):

**GitHub (International / skills.sh)**

```bash
npx skills add 1uckyneo/lumine-harness -g
```

**Gitee (Recommended in Mainland China, no GitHub access required)**

```bash
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git -g
```

### 2. Inspect and adopt in your project

Open your coding agent at the repository root (or the common parent directory covering multiple related repositories; the parent need not be a Git repo) and ask:

> Use lumine-harness to inspect this project, with English as the primary language. Show me which files you would create, change, or preserve and how I could recover them.

Review the generated Migration Proposal (boundaries, language, host adapters, backups, plus opt-in suggestions for `verify.commands` and a project-tailored `dev-servers` Skill when local dev services are detected), then approve it to apply. [Adoption, upgrade & rollback guide (in Chinese)](docs/repowiki/architecture/接入升级与迁移机制.md)

## Hosts & upgrades

- **Shared rules across hosts**: Codex, Antigravity, Trae, Qoder, OpenCode, and DeepSeek Harness share the same project rules and 4 daily Skills; real host Hooks passively record runtime observations with no manual probe step, reporting configuration presence, static checks, and actual host operation separately. [Host compatibility & limits](docs/adapter-compatibility.md)
- **Upgrading an adopted project**: update the global skill from your chosen source, then ask your agent for an upgrade proposal (preserving existing knowledge, manual edits, and recovery files):

```bash
# GitHub
npx skills update lumine-harness -g -y

# Gitee (reinstall latest directly without GitHub API)
npx skills add https://gitee.com/thrulife2gether/lumine-harness.git -g -y
```

**Upgrading to v3.9.1.** If Lumine Reader is running, run `./.lumine/cli wiki reader restart` and refresh the page. To use the new layout offline, export a fresh copy to a new directory.

**Upgrading to v3.9.0.** Under `docs/`, Lumine recognizes only `README.md` as a directory entry. The reader ignores `index.md`, including its tasks and acceptance records. Ask the agent to compare both files in each project, carry over unique content, repair links and add missing plan overviews. Preserve originals and site homepages. Review the migration proposal before applying it.

Starting with v3.8.0, run `./.lumine/cli version` in the project root to see the project and global Skill versions. Add `--json` for scripts. This reads local files only. Updating the global Skill leaves the project on its installed version until you upgrade it separately. On older projects, check `distributionVersion` in `.lumine/root.json` instead.

[Explore Lumine’s RepoWiki (in Chinese)](docs/repowiki/README.md) | [Maintainer guide (in Chinese)](AGENTS.md) | [Project docs index (in Chinese)](docs/README.md) | [Anti-bloat design charter (in Chinese)](docs/repowiki/guides/架构演进与反膨胀宪章.md) | [MIT license](LICENSE)
