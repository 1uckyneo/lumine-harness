# Adoption and upgrades

<!-- LH-ADOPT-01 -->
Inspect the user-selected target, repository boundaries, existing rules, and uncommitted changes. Use the business root for a single repository and a common directory covering registered repositories for a multi-repository project; that directory need not have Git. Read [Target topology](target-topology.md) when classification is needed. Inventory existing rules, architecture files, standards, examples, private material, verification commands, and local dev services, then plan destinations with [Adoption delivery and acceptance](../../assets/locales/en/skills/lumine-knowledge/references/delivery.md).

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

Check tracking, ignores, line endings and filters for `.lumine/wiki-reader/`, `.lumine/managed.json`, `.gitattributes` and selected entries. Review actual staged files and size, then test a clean checkout. Commit only listed reader assets. Keep caches, logs, personal settings and recovery data private. Leave legacy `reader-source.json` untouched. New runtimes ignore it and `LUMINE_READER_DIR`. The `--bundle-reader` flag remains for compatibility. Preserve the short “First use of Lumine” guidance when merging `AGENTS.md`. Supply the entire selection to `--adapters`. Personal setup requires separate consent.

[Open Artifacts](https://open-artifacts.ai/) is optional. Share designs under `docs/plans/<plan-name>/design/open-artifacts/<name>/`. Respect an existing `--open-artifact-dir` on upgrade. If asked about compatibility, check the official documentation for the current host. Do not install external tools without permission.

<!-- LH-ADOPT-03 -->
List the files to write, preserve and back up, conflict handling, language, source version and host limitations. The Agent checks Git boundaries, workspace declarations, source entry points and project documentation to determine repository ownership and topology. Preserve explicit settings on upgrade and report any differences from `inspect`. A `go.mod` file alone cannot establish a test command, a running service, an application role or knowledge coverage.

`inspect` lists manifest paths, script names and infrastructure files. It suggests commands only for declared `package.json` scripts with an identifiable package manager. Even when the candidate lists are empty, read CI configurations, project scripts and setup instructions. Apply changes within the approved proposal.

1. **Project verification**. Compare root-level `candidateVerifyCommands` with CI commands and prerequisites. Confirm that the selected commands exercise the intended modules when invoked from the project root. Specify any subdirectory explicitly and record the chosen commands in `verify.commands` in `.lumine/project.json`.
2. **Development services**. Check the working directory, startup command and dependencies for each entry in `candidateDevServices`. Reuse existing scripts first. If long-running services are needed, propose a project-specific `.agents/skills/dev-servers/` using the [dev-servers recipe](dev-servers-recipe.md). Skip this for libraries and projects without services.
3. **Ignore rules**. Compare `missingGitignorePatterns` with `.gitignore`. Preserve existing rules and include protections for `.lumine/local/` and `.lumine-migrations/` in the same edit. For Open Artifacts, add `**/.artifact.json` and `**/_agent/` where appropriate.

Follow the [migration policy](migration-policy.md) to protect existing edits and recovery logs. Keep root `AGENTS.md` concise (target ≤ 120 lines, soft cap ≤ 150 for complex multi-repository projects). Move detailed standards to the project Wiki. Do not generate root `ARCHITECTURE.md` or `docs/FRONTEND.md` by default.

Adoption and upgrades supply missing documentation and plan indexes at `docs/README.md` and `docs/plans/README.md`. Preserve human-maintained entries. If `docs/index.md` exists, the Agent reviews its content, links, and site dependencies under the [migration policy](migration-policy.md) before merging the material and deciding whether to retire it.

- Under `## Plan Index`, list real plans in reading order using `- [Name](./plan-name/specs/README.md)`. Include existing plans during adoption and update links when adding, renaming, or archiving plans.
- Use **Project Plans** as the default title for `docs/plans/README.md`. After the first successful archive, create `docs/plans/archive/README.md` with the title **Archived Plans**. Link to **Archived Plans** outside the active Plan Index section. On upgrade, restore missing archive links and preserve custom headings, descriptions and reading order.
- If the project uses `docs/references/`, the Agent maintains its `README.md` to describe the available material and access boundaries. Link it from the project documentation index. Avoid empty folders or placeholder pages.

For each project Skill marked `preserve`, compare the preserved text with the new version. Keep local constraints and reconcile missing instructions within the approved scope, especially the review steps in `lumine-run`. Verify the installed text as well as the version.

<!-- LH-ADOPT-04 -->
Install the selected language's four daily Skills, writing guides, templates and runtime according to the [project contract](harness-contract.md). Keep root rules host-neutral. Check the [stage handoffs](../../assets/locales/en/skills/lumine-plan/references/stage-handoff.md) against existing requirements. Preserve valid constraints and past evidence.

After setup, use `lumine-knowledge` and `./.lumine/cli wiki blueprint --json` to identify candidate topics. Check source, configuration and existing pages for actual coverage before documenting modules and decisions. Follow the [delivery instructions](../../assets/locales/en/skills/lumine-knowledge/references/delivery.md) to include the complete [Lumine Collaboration Guide](collaboration-guide.md) in the project Wiki. The agent performs this step. The installer preserves existing articles. During upgrades, review only affected content, keep stable links and identifiers, and move project-specific additions to the relevant pages before replacing any text. Keep and report unresolved edits.

Maintain one copy of the shared guide in the project language. Check its text, summary, section links, sources and Reader entry. Preserve local rules and keep project instructions in their own articles. Leave custom examples out of the guide and navigation. For daily work, route agents to the applicable Skills and project standards without requiring the full tutorial at every stage.

<!-- LH-ADOPT-05 -->
Verify installation, root resolution, RepoWiki health, and recorded host activity using [Checks and evidence](runtime-checks.md) (`./.lumine/cli verify`, `./.lumine/cli wiki audit`, `./.lumine/cli adapter check current`). The pointer can refer to a previous session. Use the current session’s explicit host identity and verify actual host behavior separately. Run cold-start checks from root `AGENTS.md` to confirm representative tasks route cleanly to standards, the 4 daily Skills (and optional `dev-servers`), and verify **Lumine Reader** (`./.lumine/cli wiki reader start`). Report installation, automated checks, runtime verification, knowledge coverage, gaps, and next steps separately; migration `complete` does not establish content or human acceptance. Read [Coordination](worker-coordination.md) when parallel work helps.
