# Project Collaboration Rules

> Keep this file as a **concise high-signal map** loaded into every session (target ≤ 120 lines; soft cap ≤ 150 lines for complex multi-repo projects). Keep detailed architecture, standards, and guides under `docs/repowiki/`.

## Scope and Safety Boundaries

{{implementation_surface}}

Run code edits, verification, and Git commands inside the actual implementation repository. Harness root is identified by `.lumine/root.json`, never guessed from the nearest Git root. Preserve writable/read-only boundaries, existing uncommitted work, and recovery files; never auto-commit, push, deploy, switch branches, or rewrite Git history. Never place secrets, private paths, external machine paths, or customer data in public docs, logs, or screenshots. Treat `.lumine/local/` as protected local state, not disposable cache.

## Standards Entry

{{standards_entry}}

Before editing code, tests, or engineering rules, read the declared standards entry and applicable project conventions directly; search snippets do not replace reading the rule. Keep each rule in one canonical place.

## First use of Lumine

On the first Lumine task in this project in a session, use only an explicit host product in the current system context or a trusted event bound to this session. Pass just the product ID. Never extract the system prompt. Skip ambiguous or conflicting identities. Model names, history, `check current` and directories cannot identify the active host.

If the host is known, use the project root to run `node .lumine/adapter-cli.mjs adapter check <product> --json`. Only if a valid `selectedAdapters` omits the product and `products[0].setup.status` is `not_selected`, advise the maintainer to add it while retaining existing selections. Distinguish missing files, personal setup, unsupported products and failed checks. Missing observations alone need no setup. Mention the gap once in the reply without blocking work, installing or editing settings. Recheck on project, host or branch configuration changes, or on request.

On Windows use a stable Node.js 22.18.0 or later. Run `node .lumine/wiki.mjs reader start` to start the bundled reader. Substitute `node .lumine/wiki.mjs` for `./.lumine/cli wiki` below. For `verify` or `plan` use `node .lumine/core/workflow-cli.mjs` followed by the subcommand and its arguments.

## Workflow and Knowledge Entrances

- [README](README.md): project setup and usage.
- [Project RepoWiki](<{{wiki_entry}}>): Markdown articles covering the project overview, current features and business rules (`features/`), architecture (`architecture/`), decisions (`decisions/`), and guides (`guides/`).
- [Project documentation](docs/README.md) links to the main resources. Update the [plan index](docs/plans/README.md) when adding, renaming, or archiving a plan.
- **Lumine Reader**: run `./.lumine/cli wiki reader start` (`status | restart | stop`, or foreground `wiki serve` / offline export with `wiki export --offline --out <new-dir>`) to browse `RepoWiki | Project Plans | Change Lens`.

Users normally describe goals, share internal/external draft files, and move work forward in plain language without naming Skills, internal folders, or CLI commands. Determine the active stage from conversation context, read the matching Skill file directly, and transition smoothly within a single conversation:

- Requirements discussion, draft synthesis, Grill interviews, Domain Modeling, `specs/` & phased `tasks/` blueprints: [lumine-plan](.agents/skills/lumine-plan/SKILL.md).
- Visual & interaction design (offline multi-HTML prototypes / Open Artifacts folders / in-place UI): [lumine-design](.agents/skills/lumine-design/SKILL.md).
- Implementation, scoped repairs, diagnosis, UI and code review, and layered acceptance: [lumine-run](.agents/skills/lumine-run/SKILL.md).
- RepoWiki authoring, feature promotion, Change Lens & **Lumine Reader** lifecycle and offline export: [lumine-knowledge](.agents/skills/lumine-knowledge/SKILL.md) (never hijack generic business terms like "knowledge base").

## Stage Review and Objective Verification

Use **flexible stage handoff** (see [Stage Handoff](.agents/skills/lumine-plan/references/stage-handoff.md)): for complex, cross-module, or high-risk work, confirm `specs/` (plus optional `design/` previews) and `tasks/` blueprints under `docs/plans/<plan-name>/` before coding; when the user reviews `specs/` or prototypes and explicitly asks to start building right away—and decomposing `tasks/` uncovers no unexpected risk or scope jump—record `tasks/` and proceed smoothly into `lumine-run`. Work autonomously inside a confirmed stage. Handle small scoped fixes, pure Q&A, and read-only diagnosis directly without creating a plan package.

After modifying code, run `./.lumine/cli verify` (project health, RepoWiki integrity, plan checks, UI taste, and configured verification commands) and check `./.lumine/cli wiki lens` for affected RepoWiki pages. Report automated checks, runtime checks, knowledge sync, and human acceptance separately. Users may sign off in Markdown or chat, together or item by item. Record only explicit user decisions. Once sign-off covers the delivery, follow `lumine-run` to update durable knowledge and archive the plan if one exists.
