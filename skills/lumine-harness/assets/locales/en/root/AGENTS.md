# Project Collaboration Rules

> Keep this file as a **concise high-signal map** loaded into every session (target ≤ 120 lines; soft cap ≤ 150 lines for complex multi-repo projects). Keep detailed architecture, standards, and guides under `docs/repowiki/`.

## Scope and Safety Boundaries

{{implementation_surface}}

Run code edits, verification, and Git commands inside the actual implementation repository. Harness root is identified by `.lumine/root.json`, never guessed from the nearest Git root. Preserve writable/read-only boundaries, existing uncommitted work, and recovery files; never auto-commit, push, deploy, switch branches, or rewrite Git history. Never place secrets, private paths, external machine paths, or customer data in public docs, logs, or screenshots. Treat `.lumine/local/` as protected local state, not disposable cache.

## Standards Entry

{{standards_entry}}

Before editing code, tests, or engineering rules, read the declared standards entry and applicable project conventions directly; search snippets do not replace reading the rule. Keep each rule in one canonical place.

## Workflow and Knowledge Entrances

- [README](README.md): project setup and usage.
- [Project RepoWiki](<{{wiki_entry}}>): pure-Markdown living truth covering delivered features (`features/`), architecture (`architecture/`), decisions (`decisions/`), and guides (`guides/`).
- [Project Docs Index](docs/index.md): `docs/repowiki/` holds living truth; `docs/plans/` holds 4-folder pre-coding plan packages (`specs/`, `design/`, `tasks/`, `validation/`).
- **Lumine Reader**: run `./.lumine/cli wiki reader start` (`status | restart | stop`, or foreground `wiki serve` / offline export with `wiki export --offline --out <new-dir>`) to browse `RepoWiki | Plans & Tasks | Change Lens`.

Users normally describe goals, share internal/external draft files, and move work forward in plain language without naming Skills, internal folders, or CLI commands. Determine the active stage from conversation context, read the matching Skill file directly, and transition smoothly within a single conversation:

- Requirements discussion, draft synthesis, Grill interviews, Domain Modeling, `specs/` & phased `tasks/` blueprints: [lumine-plan](.agents/skills/lumine-plan/SKILL.md).
- Visual & interaction design (offline multi-HTML prototypes / Open Artifacts folders / in-place UI): [lumine-design](.agents/skills/lumine-design/SKILL.md).
- Implementation, scoped repairs, diagnosis & layered acceptance: [lumine-run](.agents/skills/lumine-run/SKILL.md).
- RepoWiki authoring, feature promotion, Change Lens & **Lumine Reader** lifecycle and offline export: [lumine-knowledge](.agents/skills/lumine-knowledge/SKILL.md) (never hijack generic business terms like "knowledge base").

## Stage Review and Objective Verification

Use **flexible stage handoff** (see [Stage Handoff](.agents/skills/lumine-plan/references/stage-handoff.md)): for complex, cross-module, or high-risk work, confirm `specs/` (plus optional `design/` previews) and `tasks/` blueprints under `docs/plans/<plan-name>/` before coding; when the user reviews `specs/` or prototypes and explicitly asks to start building right away—and decomposing `tasks/` uncovers no unexpected risk or scope jump—record `tasks/` and proceed smoothly into `lumine-run`. Work autonomously inside a confirmed stage. Handle small scoped fixes, pure Q&A, and read-only diagnosis directly without creating a plan package.

After modifying code, run `./.lumine/cli verify` (project health, RepoWiki integrity, plan checks, UI taste, and configured verification commands) and check `./.lumine/cli wiki lens` for affected RepoWiki pages. Report automated checks, runtime checks, knowledge sync, and human acceptance separately; AI never self-approves human acceptance. After delivery sign-off, promote lasting product capabilities into `docs/repowiki/features/` and run `./.lumine/cli plan archive <plan-name>`.
