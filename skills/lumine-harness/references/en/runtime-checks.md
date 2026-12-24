# Checks and evidence

On Windows start with `node .lumine/wiki.mjs reader start` at the project root. Substitute `node .lumine/wiki.mjs` for `./.lumine/cli wiki` and `node .lumine/check.mjs` for `./.lumine/cli check`. Use `node .lumine/adapter-cli.mjs` followed by `adapter` or `skills` and arguments, or `node .lumine/core/workflow-cli.mjs` followed by `verify`, `plan` or `version` and arguments. For custom layouts use `runtime` in `.lumine/root.json`.

For a routine upgrade of a completed current-format project, check files, fingerprints, selected entries and regressions before `finalize --proposal <proposal>`. Adapter changes do not require all hosts to run. First adoption, legacy conversions and existing proposals retain their evidence requirements. When supplying `--host-evidence`, report real post-apply observations with time, session and evidence files by product. Report untested hosts separately. Historical results in `adapter check current` alone cannot identify this session.

`.lumine/cli` checks project structure, references, symbol anchors and plan packages, and runs the project's selected verification commands. The Agent checks behavior, UI quality and documentation against the implementation. Users can accept the delivery in full or item by item.

## Common commands

```bash
./.lumine/cli verify                     # Check project health, RepoWiki, plans and UI source, then run project commands
./.lumine/cli check health               # Check the root, configuration, AGENTS standards links and distribution
./.lumine/cli check taste <path>         # Find possible temporary copy in a file or directory
./.lumine/cli plan check                 # Check design references and evidence for human sign-off
./.lumine/cli wiki audit                 # Check symbol anchors and flag possible coverage and readability issues
./.lumine/cli wiki lens --range working  # Trace file and symbol changes to affected pages
./.lumine/cli adapter check current      # Inspect the recorded host and events, possibly from a prior session
./.lumine/cli adapter status selected    # Summarize static readiness and runtime evidence for selected hosts
```

For read-only diagnosis, run `check health`, `wiki audit` or `wiki lens`. Findings do not authorize repairs.

## Interpreting results

- `check health` validates local links, anchors and self-links under Required standards in root `AGENTS.md`. Start from that file with representative tasks to check that applicable rules are discoverable. Warnings such as duplicate index entries remain visible. Only errors fail the check.
- `check taste` reports paths, line numbers and possible temporary copy in Vue, HTML, TSX and JSX source. Generic hints are advisory. Invalid inputs and read errors still fail. Directories are scanned recursively. This command does not run project commands. Replace any CI dependency on placeholder failures with project-defined checks.
- Across registered repositories, `verify` automatically scans up to 20 changed UI files. It reports candidate and scanned counts, paths beyond the cap and read failures. Non-Git directories lack incremental evidence. For UI changes, the Agent still opens the actual page, fixes issues and retests affected behavior.
- `verify` runs `verify.commands` from the project root and fails if a command fails. It writes `.lumine/local/verify-receipt.json`. The `ok` field describes executed checks. The `commandStatus` field distinguishes `passed`, `failed`, `skipped` and `not-configured`. Skipping configured commands with `--skip-commands` provides partial verification. If no project commands are configured, do not report project tests as passed.
- Hosts with Stop support compare code fingerprints to distinguish changes during the turn from pre-existing edits. After a code change, Stop checks the whole workspace fingerprint and verification results. Skipped project commands cannot satisfy that check. Stop reminds once per unchanged state. Permission to stop proves neither review nor acceptance.
- `wiki check` and `wiki audit` inspect structure, links and symbols. Even when `wiki lens` reports an edited page or a `current` fingerprint, the Agent still checks its text and diagrams against source behavior.
- Report static configuration, observed Hook events and verified host behavior separately. Input after Stop cannot prove automatic continuation. Two sessions starting and stopping cannot prove isolation. Never count `not_tested`, `not_observable` or `not_applicable` as passed.

## Evidence layers and final acceptance

Report each layer separately. For an existing plan package, record results in `docs/plans/<plan-name>/validation/README.md`.

1. **Automated**. Include `verify` results, project commands actually run, failures and skipped checks.
2. **Runtime**. Record browser or CLI actions, screenshots and logs. Check Lumine Reader (`./.lumine/cli wiki reader start`) and local project services such as `dev-servers` where relevant. Mark inapplicable checks `na` and explain any missing prerequisites.
3. **Knowledge**. Record affected pages, content review, edits and updates to `.lumine/wiki.lock.json`. Update current behavior as it changes and sync only reviewed articles. After full human acceptance, check whether any lasting knowledge still needs to be added. Use `features/` for behavior and business rules, `architecture/` for current structure and local trade-offs, `decisions/` for cross-module decisions and `guides/` for standards and operations. Archiving a plan alone cannot establish promotion.
4. **Human**. Code and UI reviews feed the existing final human acceptance. Users may sign off in Markdown or chat, together or item by item. Follow `lumine-run` to record only their explicit decisions.
