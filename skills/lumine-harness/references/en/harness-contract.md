# Project contract

## Shared entry points and storage

- `.lumine/root.json` identifies the project root; `.lumine/project.json` controls language, repositories, verification commands, and knowledge settings.
- `.lumine/writing-guides/` contains the documentation and UI copy guides for the chosen language. Resolve them relative to the manifest's `runtime` directory (default `.lumine`).
- `.agents/skills/` distributes four canonical everyday Skills: `lumine-plan`, `lumine-run`, `lumine-knowledge`, and `lumine-design`. Grilling and domain-modeling modules ship inside `lumine-plan`. Projects with local dev servers may opt into a generated `.agents/skills/dev-servers/` Skill. Initialization and maintenance use `lumine-harness`.
- `AGENTS.md` stays a concise session-resident map (target ≤ 120 lines; soft cap ≤ 150 lines for complex multi-repo projects), containing safety/authorization boundaries, repository identity, minimal stage gates, a fixed `Required standards` / `Standards Entry` section, and direct links to the four daily Skills (and optional `dev-servers`).
- Keep architecture maps and detailed standards in `docs/repowiki/` rather than generating root `ARCHITECTURE.md` or `docs/FRONTEND.md`. Retire legacy files safely under [Migration policy](migration-policy.md).
- **Two focused documentation directories**:
  - `docs/repowiki/`: 100% pure-Markdown living truth (`README.md`, `features/`, `architecture/`, `decisions/`, `guides/`), with no JSON, scripts, or images mixed in.
  - `docs/plans/`: unified 4-folder pre-coding packages (`docs/plans/<plan-name>/{specs/,tasks/,design/,validation/}`) and `docs/plans/archive/` for delivered history (small scoped fixes and Q&A skip `docs/plans/`).
- `.lumine/wiki.lock.json` stores single-file and symbol fingerprints; `.lumine/wiki-navigation.json` holds optional navigation layout; `.lumine/local/` holds protected machine-local state (verify receipts, reader/dev-server PID state, private inputs) and is never treated as disposable cache.

## Artifact roles and authority

- `specs/` (`specs/README.md` + `specs/<module-spec>.md`) owns goals, scope, user flows, rules, key technical decisions, design write-back links, and observable acceptance criteria (`AC-001`, ...).
- `tasks/` (`tasks/README.md` + `tasks/<task-name>.md`) owns phased `[NEW]/[MODIFY]/[DELETE]` file-level blueprints, `- [ ]` checklists, and verification plans.
- `design/` holds optional offline multi-board HTML prototypes or [Open Artifacts](https://open-artifacts.ai/) folders (`design/open-artifacts/<name>/`).
- `validation/` holds layered acceptance records (`README.md`, optional `*.md`) and screenshots/logs.
- `docs/repowiki/` owns verified current implementation, current features and business rules (`features/`), architecture, ADRs, and operations guides. Standards authorized in `AGENTS.md` retain full authority; ordinary knowledge sync never weakens standards or turns confirmed terms into proof of implementation.

## Identity and language

- Plan packages use stable `id` values and cross-platform-safe names; acceptance criteria use explicit `AC-001` IDs; RepoWiki pages keep stable Frontmatter `id` and `<a id="..."></a>` section anchors.
- Project locale (`zh-CN` or `en`) is fixed before proposals and hashes. New filenames follow locale while keeping `README.md`, the four lowercase English RepoWiki subfolders (`features/`, `architecture/`, `decisions/`, `guides/`), and necessary technical identifiers.

## Workflow and objective verification

- Major changes flow from natural conversation (the Agent selects matching Skills autonomously) along **Specs → (optional Design written back to Specs) → Tasks → Run & Verify → Human acceptance → Update RepoWiki by topic and archive** with flexible stage handoff ([stage handoffs](../../assets/locales/en/skills/lumine-plan/references/stage-handoff.md)). Work autonomously within an approved stage. Small fixes, Q&A, and read-only diagnosis skip unnecessary ceremony.
- Implementation verification uses stateless `./.lumine/cli verify` and `./.lumine/cli wiki lens`. Host stop gates compare real workspace fingerprints against `.lumine/local/verify-receipt.json` with a 1-shot reminder and automatic circuit-breaker—no manual status-table state machine.
- Report automated tests, runtime checks, knowledge sync, and human acceptance separately. Users may sign off in Markdown or chat, together or item by item. Follow `lumine-run` to record only their explicit decisions.

## Knowledge and visual presentation

- Markdown and Mermaid text are the single source of truth. **Lumine Reader** (`./.lumine/cli wiki reader start`) renders Mermaid offline. Flowcharts favor straight lines and right-angle turns, with curves where helpful. The reader supports five-color GFM Alerts, `[NEW]/[MODIFY]/[DELETE]` badges, structured `yaml lumine` blocks, open-by-default offline `html lumine` canvases, text search, copying, and offline export (`wiki export --offline`).
