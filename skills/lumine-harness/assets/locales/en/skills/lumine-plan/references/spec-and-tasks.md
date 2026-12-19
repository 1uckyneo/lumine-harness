# Plan Packages (`docs/plans/`) & Phased Task Blueprints

## 1. Overviews and reading order

Write each overview freely. For reading order, the reader uses relative links in ordered lists, unordered lists and tables under the level-two heading shown below. The section ends at the next H1 or H2. Links in paragraphs, examples and other sections do not set the order.

| Location | Heading | What to include |
| --- | --- | --- |
| `docs/plans/README.md` | `## Plan Index` | Keep the active overview. Its default title is **Project Plans**. Link each new plan to `./<plan-name>/specs/README.md` |
| `docs/plans/archive/README.md` | `## Plan Index` | Create after the first successful archive with the default title **Archived Plans**. Have `lumine-run` update both groups |
| `specs/README.md` | `## Spec Index` | Link the module specs. Keep the plan stage in frontmatter `status` |
| `design/README.md` | `## Design Index` | Add with the first design. Link prototypes, design projects or registered in-place previews in the specs |
| `tasks/README.md` | `## Task Index` | List tasks and dependencies with plain links. Keep checkboxes in individual task files |
| `validation/README.md` | `## Validation Index` | Keep the acceptance summary, link reports and save screenshots or logs as evidence |

Preserve the existing order when updating progress, status or evidence. Place new items by group and dependency, appending if the position is unclear. Only reorder existing items at the user’s request or when execution dependencies change. Explain the reason briefly.

The first valid link to each target sets its position. Unlisted items stay accessible. Check and fill in missing overviews or entries. Reordering does not change task progress or acceptance results. `plan check` flags duplicate, broken and out-of-scope index links. These warnings alone do not fail the check. It neither judges the phase order nor rewrites the overview.

## 2. Document Naming, Stage Status & Relative Links

- **Naming & tab consistency**:
  - `specs/`: align the filename stem, document H1 and `specs/README.md` link text. The Spec Index sets the order.
  - `tasks/`: use numeric phase prefixes `NN-<core-name>.md` and an H1 containing that core name (e.g. `Milestone 0: <core-name>`).
  - Avoid volatile version strings (such as `v3.6.1`) in document titles; record versions in body prose. Mismatches between H1, filename stem, and overview link text trigger a non-blocking `PLAN_DOC_TITLE_MISMATCH` warning in `./.lumine/cli plan check`.
- Record the current stage in `status` in the frontmatter of `specs/README.md`. Update it as the plan advances. Lumine Reader explains each stage. The shared Lumine Collaboration Guide lists all seven stages and six validation statuses.

  | Status | Meaning |
  |---|---|
  | `draft` | Still being drafted, before review. The reader assumes this value when `status` is missing |
  | `spec-review` | Awaiting review or revision of scope, rules and acceptance criteria. New plans use this value in the template |
  | `design-review` | `design/` previews are ready for human review |
  | `tasks-ready` | `tasks/` blueprint is ready and awaiting go-ahead |
  | `in-progress` | Implementation is underway and not yet fully verified |
  | `verified` | Automated, runtime, and knowledge checks passed; awaiting human sign-off |
  | `archived` | Moved to `docs/plans/archive/`. Check validation records for knowledge updates. |

Because specs and tasks live inside `specs/` and `tasks/`, link sibling folders using `../`:
- Design prototypes: `[Overview Prototype](../design/01-overview.html)` or `[Design Project](../design/open-artifacts/checkout)`
- Tasks & validation: `[Phase 1 Tasks](../tasks/01-core-api.md)`, `[Acceptance](../validation/README.md)`
- Source symbols: `[runVerify](source://src/core/verify-runner.ts#runVerify)`
- Source draft hygiene: shared in-repo reference drafts (e.g., `docs/references/`) stay untouched and may be linked with relative paths; **never write external machine-local absolute paths into shared plan files**—distill only the agreed rules and ACs.

**Lumine Reader** intercepts all of these links for seamless in-app navigation, Interactive Design Stage previews, Open Artifacts folder inspection, and `← Return` back to the exact tab and document.

## 3. From specs to tasks

If the stack or project layout is undecided, draft the goals, dependencies and acceptance checks. Mark open decisions. Once the user confirms key choices, add actual file paths and test commands. Keep the current plan stage until the tasks are actionable.

State who can act, under what conditions and how to check the result. Separate tentative ideas and open questions from confirmed rules. When the user changes a decision, revise the original rule, explain what it replaces and link to it from related modules.

Suppose the user changes “Any member can delete a draft” to “Only the author can delete it.” Update the affected criterion and add a counterexample if needed.

```markdown
### AC-001: The author deletes a draft
After deleting their draft, the author reopens the list. The draft is gone.

### AC-002: Other members cannot delete the draft
Other members see no delete action. A direct delete request returns 403 and leaves the draft intact.
```

Trace the change through roles, APIs, UI states, designs and existing tasks. Reread current files and preserve manual edits and unrelated progress. Retain IDs for existing criteria and assign unique IDs to new ones. Identify rework and retests for completed tasks. Evidence from a previous version does not verify changed behavior. For a task breakdown alone, stop for review after delivering `tasks/`.

Each `tasks/<task-name>.md` should tell the next contributor where to start, what to change and what to check.

1. In one to three sentences, state the goal, prerequisites and constraints.
2. Use GFM alerts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`) for conditions or risks. Avoid inline HTML like `<div style="...">`. Keep alerts separate, never stacked or nested.
3. Group `- [ ]` items by phase. Mark each file operation `[NEW]` / `[MODIFY]` / `[DELETE]` so the reader can show its badge. The paths below are illustrative. Use verified project paths.

   ```markdown
   ### Phase 1: Enforce deletion permissions
   - [ ] [MODIFY] `src/drafts.ts` Return deletion permissions in the list and recheck authorship before deleting.
   - [ ] [NEW] `tests/drafts.test.ts` Cover AC-001 and AC-002. Check the response and stored data.

   ### Phase 2: Update the available actions
   - [ ] [MODIFY] `src/drafts-page.ts` Use permissions from the API to show the delete action and handle denied requests.
   ```

4. List test commands, live steps and expected results, affected `docs/repowiki/` pages and questions for human review. In this example, check the actions available and the outcome of deletion attempts as both the author and another member.

## 4. Validation and archiving

Separate automated tests, runtime checks, knowledge updates and human acceptance. For each, record conditions, observed results and a link to reproducible evidence. Explain `na` when a check does not apply. Use `unverified` when the environment is unavailable. Format the six statuses below as inline code so the reader can display the labels.

  | Status | Meaning |
  |---|---|
  | `passed` | Executed with reproducible evidence (command output, screenshot or log) |
  | `failed` | Executed but did not meet expectations; re-verify after fixing |
  | `pending` | Not yet executed or confirmed; for human acceptance it awaits sign-off |
  | `unverified` | No evidence obtainable in this environment (e.g. needs cross-session observation in the host product); not a pass |
  | `approved` | Human acceptance only. Record explicit sign-off on the same item. AI cannot approve it. |
  | `na` | This change does not involve the dimension; state the reason |

When adding `validation/README.md` to a plan, keep the headings and column names below. Link reports in the index. Replace the example ID and use one row per current criterion. Compare the IDs and all four results with `./.lumine/cli plan show <plan-name>` to catch omissions and unrecognized entries.

```markdown
## Validation Index

## Acceptance Summary

| AC | Automated | Runtime | Knowledge | Human | Evidence |
| --- | --- | --- | --- | --- | --- |
| AC-001 | pending | pending | pending | pending | Awaiting verification |
```

- **Only the user decides.** Give each criterion a stable ID unique across the plan. Keep the template headers, with one row per item and all four layers. Users can sign off in Markdown or chat, together or item by item. Follow `lumine-run` to record explicit decisions. For example, write “approved by user (recorded from chat), draft was gone on reopening” in the relevant evidence cell. A date or approval elsewhere is insufficient. Run `./.lumine/cli plan check` for missing evidence (`HUMAN_ACCEPTANCE_PREMATURE`) and compare the record with the actual decision.
- **Review knowledge before archiving.** Update verified behavior during implementation. After full sign-off, add any remaining durable knowledge to the appropriate `docs/repowiki/` folder (`features/` for product capabilities/rules; `architecture/` for living system/engineering architecture and local trade-offs; `decisions/` for cross-module/selection ADRs & known limits, or inline in `architecture/` for small repos; `guides/` for standards/runbooks), run a RepoWiki structure review (new modules, splits, merges, renames, folder moves, `.lumine/wiki-navigation.json`—always preserving stable `id`s via `git mv`, recording the outcome in `validation/`), then run `./.lumine/cli plan archive <plan-name>`.
