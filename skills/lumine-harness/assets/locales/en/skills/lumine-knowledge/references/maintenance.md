# RepoWiki Maintenance & Lumine Reader Lifecycle

## 1. Single Source of Truth & Persistence Boundaries

- **100% Pure Markdown `docs/repowiki/`**: Only `.md` files with minimal Frontmatter, inline `[label](source://path#symbol)` links, offline Mermaid diagrams, `yaml lumine` blocks, and open-by-default `html lumine` canvases.
- **Single Lockfile**: All file and symbol fingerprints live in `.lumine/wiki.lock.json` (unrelated edits in the same file do not falsely mark symbol-anchored pages stale).
- **Externalized Navigation**: Optional reader navigation lives in `.lumine/wiki-navigation.json`.
- **Privacy**: Respect `.gitignore` and exclusions; never copy secrets, private absolute paths, or `.lumine/local/` machine state into shared RepoWiki pages.

## 2. Controlled Lumine Reader Lifecycle & Anti-Collision Rules

### Brand-Namespaced Triggers Only
- Launch, check, restart, or stop **Lumine Reader** only when the user explicitly says **Lumine Reader**, **Lumine Project Reader**, or **RepoWiki Reader**.
- **Never hijack generic business words**: Terms like "knowledge base", "knowledge reader", or "knowledge cards" often belong to the target product itself (e.g., education or learning platforms). Disambiguate from context or ask before launching Lumine Reader.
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
./.lumine/cli wiki blueprint --json        # Topology, stack, and 9 documentation topic gap scan
./.lumine/cli wiki lens --range working    # Map code diffs to changed symbols, impacted RepoWiki pages & uncovered module signals
./.lumine/cli wiki sync --all              # Validate symbols/views and refresh .lumine/wiki.lock.json
./.lumine/cli wiki audit                   # Audit 9 doc topics, symbols, oversized docs, diagram clarity, and text walls
./.lumine/cli wiki export --out <dir>      # Export a static site for HTTP hosting
```

Update only impacted pages after inspecting `wiki lens` (and review any uncovered module signals); promote delivered specs by content type into `docs/repowiki/{features,architecture,decisions,guides}/` and run a milestone structure review (splits, merges, renames, folder moves, `.lumine/wiki-navigation.json`—keeping stable `id`s via `git mv`) before archiving plans. After a successful archive, follow `lumine-run` to update the active and archived plan indexes. Run `./.lumine/cli verify`. See [Authoring & Diagrams](authoring-and-diagrams.md) and [Presentation](presentation.md).
