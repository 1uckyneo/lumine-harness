# Stage Handoff & Confirmation Principles

Lumine Harness combines **clear pre-coding human gates** with **smooth single-conversation flow and autonomous execution inside an approved stage**. Users do not need to name Skills or internal folders in chat; the Agent selects and reads the matching Skill from conversation intent and project stage.

## Flexible Stage-Gating Rules

1. **New features, cross-module work, or architectural changes (`docs/plans/<plan-name>/`)**:
   - **Specs Review (`specs/`)**: Synthesize rough chat ideas, one-line requests, or internal/external draft files against the real codebase (using Grill clarification when needed) and write settled rules plus open decisions into `specs/README.md` and `specs/<module-spec>.md` as they converge (stay conversational without writing files if the user explicitly asks to brainstorm first). Confirm goals, business rules, technical choices, and ACs directly in chat or in **Lumine Reader** (`./.lumine/cli wiki reader start` -> `?view=plans`).
   - **Design Review (UI/UX trade-offs only)**: Transition to `lumine-design` in the same conversation to create offline multi-board HTML prototypes, Open Artifacts project folders (`design/open-artifacts/<name>/`), or in-place UI under `design/`, then write finalized `../design/...` links and interaction decisions back into `specs/<module-spec>.md`.
   - **Tasks Blueprint & Build Handoff (`tasks/`, flexible gating)**:
     - **Default two-step gate (complex, cross-module, or high-risk work)**: Write `tasks/README.md` and phased `tasks/<task-name>.md` file-level blueprints and obtain human confirmation before entering `lumine-run`.
     - **Explicit direct-build fast-track**: When scope is clear and the user reviews `specs/` or prototypes and **explicitly asks to start building right away** (e.g., “Looks good, go ahead and implement it”), record concise `tasks/` blueprints for tracking; if decomposition uncovers **no unexpected scope expansion, breaking change, or hidden risk**, transition directly into `lumine-run` without forcing an extra confirmation round. If unexpected risk emerges during decomposition, pause and report it first.
   - **Autonomous Execution Inside Stage**: Once inside confirmed scope, implement code, tests, `./.lumine/cli verify`, and RepoWiki sync autonomously without asking about routine edits.
   - **Layered Acceptance, Promote & Archive**: Record Automated, Runtime, Knowledge, and Human layers separately in `validation/README.md` (AI never self-approves human acceptance). After human sign-off, promote lasting product capabilities into `docs/repowiki/features/` and run `./.lumine/cli plan archive <plan-name>`. Only after success, follow `lumine-run` to update both plan indexes.
2. **Scoped fixes, rule maintenance, Q&A, or read-only diagnosis**:
   - Execute directly within authorization without forcing a `docs/plans/` package.
   - Read-only diagnosis never edits code.

## When to Pause and Escalate Immediately

- Unresolvable product or business ambiguity that cannot be derived from code or docs.
- Unexpected destructive changes, schema migrations, or external side effects discovered while breaking down `tasks/` or implementing (e.g., remote pushes, user-level config, production deployments).
- Repeated verification failures pointing to a design trade-off rather than a clear implementation bug.
