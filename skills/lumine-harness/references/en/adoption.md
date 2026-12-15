# Adoption and upgrades

<!-- LH-ADOPT-01 -->
Inspect the user-selected target, repository boundaries, existing rules, and uncommitted changes. Use the business root for a single repository and a common directory covering registered repositories for a multi-repository project; that directory need not have Git. Read [Target topology](target-topology.md) when classification is needed. Inventory existing rules, architecture files, standards, examples, private material, verification commands, and local dev services, then plan destinations with [Adoption delivery and acceptance](../../assets/skills/lumine-knowledge/references/delivery.md).

Distinguish team rules from machine-local overrides. Without explicit permission to share them, keep personal branches, private Skill contents, private paths, and individual workflows out of shared `AGENTS.md`, RepoWiki pages, and rule sources.

<!-- LH-ADOPT-02 -->
Resolve language and selected host adapters before generating a concrete migration proposal. Use Node.js 22.18.0 or a later stable release to run installation tools. Generated external Hooks and the installed CLI launcher read `LUMINE_NODE` (absolute executable path) from their launching environment or fall back to their `PATH`. If the runtime check fails, report the actual version, minimum version, and next action before writing anything. Preserve business `package.json`, `.nvmrc`, dependencies, and user runtime configuration:

```bash
node scripts/harness-manager.mjs inspect <target-root>
node scripts/harness-manager.mjs proposal <target-root> --locale en --adapters <list-or-none> --output <proposal.json>
node scripts/harness-manager.mjs adopt --proposal <proposal.json>
```

For an existing project, run `./.lumine/cli version` at the project root to see the project’s Lumine version and any global Skill version detected on this machine. The command reads local files without checking for new releases online. Older projects may lack this command. In that case, check `distributionVersion` in the project's `.lumine/root.json` and in `assets/harness/root.json` under the global Skill directory.

After updating the global Skill, upgrade each existing project separately. Generate a proposal with `upgrade --plan <target-root> --locale en --output <proposal.json>`. After review and approval, run `upgrade --apply --proposal <proposal.json>`. Quote paths containing spaces and replace the placeholders before running the commands.

When a team collaborates with [Open Artifacts](https://github.com/openartifactsai/open-artifacts), place shared artifact folders under `docs/plans/<plan-name>/design/open-artifacts/<name>/` (legacy `--open-artifact-dir <directory>` remains supported and preserved on upgrade). Lumine has zero hard dependency on Open Artifacts and does not maintain a host compatibility matrix: if a user asks whether their host supports Open Artifacts during adoption, inspect `https://github.com/openartifactsai/open-artifacts` latest docs for the current host and never auto-install external plugins.

<!-- LH-ADOPT-03 -->
The proposal lists exact writes, preserved files, conflicts, backups, language, source version, and host limitations. Based on `inspect` findings, also offer three opt-in enhancements for explicit user approval:
1. **Suggested `verify.commands`**: populate `.lumine/project.json` from detected `candidateVerifyCommands` (e.g., `pnpm typecheck`, `pnpm test`, `go test ./...`).
2. **Optional project `dev-servers` Skill**: when `candidateDevServices` are detected (web/api/worker/monorepo dev servers), follow [dev-servers recipe](dev-servers-recipe.md) to generate `.agents/skills/dev-servers/` (skip for pure libraries or doc repos).
3. **`.gitignore` hygiene**: suggest adding any `missingGitignorePatterns` (e.g., `.lumine/local/`, `.lumine-migrations/`, `**/.artifact.json`, `**/_agent/`).

Follow the [migration policy](migration-policy.md) to protect existing edits and recovery logs. Keep root `AGENTS.md` concise (target ≤ 120 lines, soft cap ≤ 150 for complex multi-repository projects). Move detailed standards to the project Wiki. Do not generate root `ARCHITECTURE.md` or `docs/FRONTEND.md` by default.

Adoption and upgrades supply missing documentation and plan indexes at `docs/README.md` and `docs/plans/README.md`. Preserve human-maintained entries. If `docs/index.md` exists, the Agent reviews its content, links, and site dependencies under the [migration policy](migration-policy.md) before merging the material and deciding whether to retire it.

- Under `## Plan Index`, list real plans in reading order using `- [Name](./plan-name/specs/README.md)`. Include existing plans during adoption and update links when adding, renaming, or archiving plans.
- Use **Project Plans** as the default title for `docs/plans/README.md`. After the first successful archive, create `docs/plans/archive/README.md` with the title **Archived Plans**. Link to **Archived Plans** outside the active Plan Index section. On upgrade, restore missing archive links and preserve custom headings, descriptions and reading order.
- If the project uses `docs/references/`, the Agent maintains its `README.md` to describe the available material and access boundaries. Link it from the project documentation index. Avoid empty folders or placeholder pages.

<!-- LH-ADOPT-04 -->
Apply the [Project contract](harness-contract.md) to install the four daily Skills, templates, and `.lumine/` in the chosen language, reconciling conflicting active guidance while preserving valid constraints and historical evidence. Keep root rules host-neutral; maintain selected Adapter configs separately. After installation, continue with `lumine-knowledge` using `./.lumine/cli wiki blueprint --json` to build a 100% pure-Markdown `docs/repowiki/` covering major modules plus project-specific collaboration guides written with natural developer conversation examples (never teaching internal folder-path chants). Upgrades update only affected rules, guides, modules, and gaps without regenerating unchanged knowledge.

<!-- LH-ADOPT-05 -->
Verify installation, root resolution, RepoWiki health, and host status using [Checks and evidence](runtime-checks.md) (`./.lumine/cli verify`, `./.lumine/cli wiki audit`, `./.lumine/cli adapter check current`). Run cold-start checks from root `AGENTS.md` to confirm representative tasks route cleanly to standards, the 4 daily Skills (and optional `dev-servers`), and verify **Lumine Reader** (`./.lumine/cli wiki reader start`). Report installation, automated checks, runtime verification, knowledge coverage, gaps, and next steps separately; migration `complete` does not establish content or human acceptance. Read [Coordination](worker-coordination.md) when parallel work helps.
