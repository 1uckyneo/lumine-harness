# Adoption Delivery & Layered Acceptance

Use this checklist for initial adoption and upgrades. Installing tooling is never equivalent to completing project knowledge delivery.

## 1. Default Adoption Deliverables

- **Concise Map-Entry `AGENTS.md`**: Keep target ≤ 120 lines (soft cap ≤ 150 lines for complex multi-repo projects) with scope redlines, authorized standards entry, Skill routes, and optional project service route; move detailed standards and architecture into `docs/repowiki/`.
- **Project-Specific Guides**: Deliver collaboration and operations guides tailored to this repository under `docs/repowiki/guides/`. **Never teach users to recite internal folder paths or CLI commands** (like "create a plan package under `docs/plans/` and draft `specs/`"); write natural developer conversation examples covering rough chat ideas, one-line full-proposal requests, internal/external draft files, autonomous single-conversation Skill switching, flexible stage handoff, and small fixes/read-only diagnosis, and **always include both status reference tables (7 plan stage statuses + 6 layered acceptance statuses)** so readers understand every badge in Lumine Reader.
- **Optional `dev-servers` Skill**: When `inspect` detects local frontend/backend/worker services (`candidateDevServices`), offer to generate `.agents/skills/dev-servers/` using `references/en/dev-servers-recipe.md`. Skip for libraries or doc-only repos.
- **Documentation and navigation**. Check relative links in `docs/README.md`. Keep current behavior in `docs/repowiki/` and plans in `docs/plans/`. If `docs/references/` exists, document sources, uses and access limits once in its `README.md`. References do not enter the reader or agent context automatically and do not establish implementation or acceptance.
- On upgrade, Lumine ignores `index.md` as an entry point. Reconcile existing content, rules and links, preserving unique material, site homepages and manual edits. Fix active links and affected Wiki watch paths before refreshing fingerprints.
- **Major-Module Coverage**: Cover applicable pages across the 9 documentation topics anchored with `source://path#symbol` rather than measuring by page count, avoiding internal framework jargon ("9 pillars") in business-facing prose.

## 2. Layered Acceptance Criteria

1. **Installation & Health**: Distribution, root resolution, config, `.gitignore` hygiene, and selected host configs pass `./.lumine/cli verify`.
2. **Content & Visual Clarity**: Pages navigate cleanly in **Lumine Reader** (`RepoWiki | Plans & Tasks | Change Lens`), diagrams respect layered authoring rules (zero dense-unlayered spaghetti), and rules have no conflicting authority.
3. **Cold-Start & Live Checks**: A fresh Agent starting from `AGENTS.md` routes cleanly to standards and Skills; Lumine Reader navigation, offline Mermaid diagrams, and source drawers work; any generated `dev-servers` lifecycle is live-tested. Report host Hooks from passive observed runtime evidence only.
4. **Human Acceptance**: Explicit human sign-off; AI never self-approves human acceptance.
