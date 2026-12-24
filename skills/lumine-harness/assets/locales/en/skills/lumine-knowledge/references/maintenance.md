# RepoWiki Maintenance & Lumine Reader Lifecycle

On Windows replace `./.lumine/cli wiki` below with `node .lumine/wiki.mjs`. Use the committed `.lumine/wiki-reader/`. See [reader instructions](../SKILL.md) for recovery.

## 1. Single Source of Truth & Persistence Boundaries

- **100% Pure Markdown `docs/repowiki/`**: Only `.md` files with minimal Frontmatter, inline `[label](source://path#symbol)` links, offline Mermaid diagrams, `yaml lumine` blocks, and open-by-default `html lumine` canvases.
- **Single Lockfile**: All file and symbol fingerprints live in `.lumine/wiki.lock.json` (unrelated edits in the same file do not falsely mark symbol-anchored pages stale).
- **Externalized Navigation**: Optional reader navigation lives in `.lumine/wiki-navigation.json`.
- **Privacy**: Respect `.gitignore` and exclusions; never copy secrets, private absolute paths, or `.lumine/local/` machine state into shared RepoWiki pages.

## 2. Controlled Lumine Reader Lifecycle & Anti-Collision Rules

### Brand-Namespaced Triggers Only
- Launch, check, restart, or stop **Lumine Reader** only when the user explicitly says **Lumine Reader**, **Lumine Project Reader**, or **RepoWiki Reader**.
- “Knowledge base”, “knowledge reader” and “knowledge cards” may refer to the project’s own features. Do not start Lumine Reader based on those terms alone. Use context first and ask only if the intended feature remains unclear.
- Reading Markdown directly or running `wiki query` / `wiki lens` does not require starting the HTTP server.

### Lifecycle Commands
State is persisted in `.lumine/local/wiki/reader-server.json` (logs in `.lumine/local/wiki/reader-server.log`):

```bash
./.lumine/cli wiki reader start [--port 4318] [--json]    # Start or reuse (auto-shifts if port busy with unrelated app)
./.lumine/cli wiki reader status [--json]                 # Check running status, PID, and loopback URL
./.lumine/cli wiki reader restart [--port 4318] [--json]  # Verify ownership and restart cleanly
./.lumine/cli wiki reader stop [--json]                   # Verify ownership and stop safely (never kill unknown PIDs)
./.lumine/cli wiki serve [--port 4318]                    # Foreground mode for direct terminal log visibility
```

Safety rules: bind only `127.0.0.1`; serialize transitions with `.lumine/local/wiki/reader-server.lock.d`; verify ownership via `/api/config` `rootHash` and exact `--root` matching so `start`/`restart`/`stop` clean up unregistered same-project reader orphans and roll back timed-out spawns without ever touching other projects or unknown PIDs; report HTTP reachability separately from full browser visual verification.

### Offline Export

`wiki export --offline --out "<new directory>"` creates a folder. The top-right action in the live reader downloads a ZIP. Extract it fully and double-click `index.html`. Both capture a snapshot including available source code referenced by the docs. Export again after updates. Add `--no-sources` only when requested. The text of the documents stays intact.

## 3. Incremental Sync & Audit Loop

Run `./.lumine/cli version` at the project root to check the project version and any globally installed Skill version detected locally. It works offline. Older projects may lack this command. Check `distributionVersion` in `.lumine/root.json` instead. After updating the global Skill, upgrade each existing project separately.

```bash
./.lumine/cli wiki blueprint --json        # List manifests, candidate topics and possible coverage gaps
./.lumine/cli wiki lens --range working    # Map code diffs to changed symbols, impacted RepoWiki pages & uncovered module signals
./.lumine/cli wiki sync <doc-id> ...              # Validate symbols/views and refresh .lumine/wiki.lock.json
./.lumine/cli wiki audit                   # Check symbol anchors and flag pages that may need splitting or diagrams
./.lumine/cli wiki export --out <dir>      # Export a static site for HTTP hosting
```

Use `wiki lens` to find affected pages and unmapped modules. Even when a page changed or its fingerprint is `current`, check its text and diagrams against source behavior. Update affected pages and sync only their reviewed IDs. Use `--all` only after reviewing the entire Wiki.

Update verified behavior during implementation. After full acceptance, add any remaining durable knowledge by topic to `docs/repowiki/{features,architecture,decisions,guides}/`. Before archiving, review splits, merges, renames, folder moves and navigation in `.lumine/wiki-navigation.json`. Keep stable IDs and repair references when moving files with `git mv`. Record the review in `validation/`. After archiving, follow `lumine-run` to update the active and archived plan indexes. Run `./.lumine/cli verify` and `./.lumine/cli wiki audit`. Check affected navigation, link destinations and rendered diagrams. For shared rendering changes, cover the existing diagrams and affected export modes. Report what you saw and what you could not test. See [Authoring & Diagrams](authoring-and-diagrams.md) and [Presentation](presentation.md).
