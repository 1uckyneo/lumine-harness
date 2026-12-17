# Migration and recovery policy

## Scope and preconditions

Inspect tracked, staged, untracked, nested Git, and worktree state. Bind a proposal to target identity, source version, language, operations, pre/post baselines, and backups. Continue when existing authorization covers the proposal; an approval field cannot substitute for authorization. Preserve unexpected edits and conflicts without stashing, resetting, or overwriting.

## Project content

Preserve valid safety, business, read-only, and Git constraints in a concise project `AGENTS.md` map (target ≤ 120 lines; soft cap ≤ 150 lines for complex multi-repo projects). Move technical details to owning standards under `docs/repowiki/guides/`, relocating unique rules and project-specific permissions before deleting duplicate text. Never rewrite historical evidence or approvals as new states; permanent locale switches update managed resources and defaults for new files without bulk-translating human or historical documents.

Retain project-specific Skills (including optional generated `dev-servers`); expose the four canonical daily Skills (`lumine-plan`, `lumine-design`, `lumine-run`, `lumine-knowledge`). Check these four directories for unmanaged legacy files. Retire them within the authorized upgrade only if they match historical upstream files byte for byte, no current entry or project references them, and originals are recoverable. Preserve and report local modifications and unknown files. Legacy format readers stay isolated in migration/compatibility modules rather than cluttering daily Skills.

## Recoverable writes

Every project follows preflight, staging, apply, verify, and completion. Save recovery backups in `.lumine-migrations/` before atomic replacement; recovery logs do not depend on the Runtime being replaced and are never disposable cache.

Resume only from expected old or already-applied states; any third state is treated as an external edit. Roll back only files still matching this migration's output so subsequent human edits stay safe. Record cross-repository operations individually rather than assuming an atomic transaction.

`.lumine/wiki.lock.json`, `.lumine/wiki-navigation.json`, `.lumine/wiki-aliases.json`, and `.lumine/project-checks/` are project assets that Runtime upgrades must preserve. Never wipe `.lumine/local/` blindly.

## Hosts and external actions

Install selected adapters only, respecting host requirements for user configuration, project permissions, and plugin installation. Source, standalone Skill, and Plugin distributions share canonical content without host-specific Skill copies. Without real Hook or read evidence, report static readiness only. Never auto-commit, push, or alter global user config during adoption.

## Artifact integration and retiring old entry points

Map each existing artifact clearly in the proposal: active specs/designs/tasks/acceptance into `docs/plans/<plan-name>/{specs/,design/,tasks/,validation/}`, living architecture/features/decisions/guides into `docs/repowiki/`, delivered archives in `docs/plans/archive/`, and private originals in `.lumine/local/`.

Preserve `docs/index.md` by default, including unchanged managed copies. The Agent merges unique material into `docs/README.md`, preserving human-maintained navigation and custom Wiki home pages. Check root instructions, relative links, `source://` references, Wiki watch paths, and site builds. Keep the original and report any outstanding dependencies or unclear ownership. Assess nested indexes separately.

Include reviewed content in the proposal through `--overrides`. Only add a path to `--reviewed-retirements` after verifying that removal is safe and authorized. Review files to keep, replace, and remove. Confirm that another upgrade does not recreate the retired entry. The Agent updates preserved Wiki pages and their lock file separately.

Do not generate root `ARCHITECTURE.md` or `docs/FRONTEND.md` by default. Migrate unique content to `docs/repowiki/` and repair active links before retiring legacy files through an authorized proposal. Preserve and report anything unsafe to retire.
