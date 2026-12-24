# Changelog

## Unreleased

- Move the repository identity and public installation links to `1uckyneo/lumine-harness`.
- Document the host-neutral canonical Skill, generated Codex Plugin wrapper, repository Marketplace catalog, and eight Agent Adapter boundaries.
- Rename the reusable package to `lumine-harness` and all generated project phase Skills to `lumine-harness-*`.
- Make `skills/lumine-harness` the single canonical source; the Codex Plugin wrapper is generated and checked for drift.
- Add explicit ZCode and DeepSeek Harness Adapter contracts alongside Codex, Qoder, Trae, Kimi Code, Cursor, and OpenCode.
- Keep `.agents/skills` and root `AGENTS.md` as the only shared Skill and instruction sources.

## 4.5.1 - 2026-12-24

- Distinguish denied loopback access, invalid ports, address conflicts and other listen failures in `wiki reader` and `wiki serve`. Automatic port selection retries only on address conflicts. The project Skill explains how to request local listening permission.
- Check listening access before replacing a running reader. A denied preflight preserves the existing service. Reuse and explicit stop still work without opening a new service.

## 4.5.0 - 2026-12-24

- Deliver the complete reader under `.lumine/wiki-reader/` on adoption and upgrade. The initial bundle contains 338 files (19,852,271 bytes). Commit these files with the project. A new checkout needs Node.js 22.18.0 or a newer stable release, with no global Skill, separate reader, or application dependency installation.
- Run `node .lumine/wiki.mjs reader start` from the project root. The reader verifies the project manifest and its assets before use. It ignores shared directories, `LUMINE_READER_DIR` and legacy local hints. Upgrade old projects through a reviewed proposal. Keep local state and protected material private.
- Complete routine upgrades after checking project assets and selected entries. Verify host sessions separately, including when adding an Adapter. Retain the evidence requirements of first adoption, legacy conversion and previously issued proposals.
- Check explicitly identified hosts once per project session. An unselected Adapter does not prevent reading. Keep user settings separate, load OpenCode through its project JavaScript entry, and ship the matching DeepSeek Harness preview bridge only when selected.
- Validate Windows checkout bytes, shell launchers, process ownership and offline reading with a portable [delivery test](scripts/check-reader-delivery.ts). See [Adapter compatibility](docs/adapter-compatibility.md) for product-specific limits and the [release checks](docs/plans/阅读器随仓交付与宿主适配/validation/复现与检查记录.md) for the Windows builds and commands exercised.

## 4.4.1 - 2026-12-22

- Keep `lumine-harness` as the only global Skill. Store both Chinese and English daily Skill entries as templates so recursive discovery no longer exposes them in unrelated projects.
- Use regular project entries for the four daily Skills in the source checkout and in adopted projects. Check nested discovery, template parity and both installation languages.

## 4.4.0 - 2026-12-20

- Route flowchart branches, joins and return paths around measured labels, shapes and group titles. Keep explicit curves, give arrows distinct landing points where space permits and let wide diagrams scroll within the article. Use the same rendering in the live reader and offline exports.
- Keep direct article links when opening different offline folders in one tab. Retain the project reset when a running reader changes projects.
- Audit the prose readers see, count a paragraph under its own heading and separate file indexes from implementation references. Recognize source-linked tables on implementation pages, list all large-file findings and stop attributing unrelated article sources to diagrams.
- Teach both language variants to distinguish user-facing exceptions from implementation detail, check source destinations, and review diagrams at reading size. Existing CLI commands, configuration and approval steps are unchanged.

## 4.3.0 - 2026-12-20

- Follow each source link to its own symbol or line range, even when a page cites the same file several times. Keep keyboard focus inside the open mobile menu. Omit raw dependency samples and discovery hints from the Reader's blueprint payload.

- Open a project's documented technology stack from the Reader home page. Jump straight to a single article in sections without introductions. Existing section links still work online and offline.
- Review topic declarations and possible matches under knowledge maintenance. CLI and Reader summaries now explain what the counts measure. The dependency preview samples different manifests and preserves distinct version declarations. Node package and direct Go module declarations can appear without a curated framework label.
- Trace how software actually uses dependencies, writes and restores data, and behaves under deployment constraints. Both languages distinguish observed behavior, conditional risks and proposed changes. Refresh only reviewed knowledge pages during incremental updates.

## 4.2.0 - 2026-12-20

- Start a project, pick up an existing codebase or resume work in a new conversation. The bilingual collaboration guide follows design decisions through to a running build and shows how to accept individual results.
- Work with the same agent on a design system, pages or a specific interaction. Distinguish editable design projects, standalone HTML previews and live application routes.
- Simplify unobstructed flowchart branches and joins in the Reader, including mixed diagrams with decisions and labels. Keep authored curves and give decision nodes and branch labels distinct styling in online views, offline folders and SVG exports.

## 4.1.0 - 2026-12-20

- Plan large changes across conversations. Group questions by what depends on the answer, follow the user's preferred pace, and carry confirmed changes through specs, designs, tasks and acceptance criteria. Agreement on a rule alone does not authorize implementation.
- Learn the workflow in either language with two worked examples, from a new product to changes in an existing system. The guide also covers quick fixes, the Reader, handoffs and scoped sign-off.
- Install only `lumine-harness` globally. Adoption supplies the four daily project Skills and short writing examples. During upgrades, the agent reconciles the shared guide with existing Wiki edits and links. CLI commands, plan structure and acceptance records remain compatible.

## 4.0.2 - 2026-12-17

- Fix a 4.0.1 regression where an earlier approval could conceal an explicit withdrawal or conflicting human verdict in the same cell. Check current records with `./.lumine/cli plan check` and keep history outside the active summary.
- Restrict the legacy generic reviewer marker to an unqualified entry. For human sign-off use `approved by user` with the confirmed scope. AI review cannot authorize acceptance.
- Document safe cleanup of unused, recoverable historical Skill files without deleting local customizations.

## 4.0.1 - 2026-12-17

- Clarify how users can accept individual criteria in Markdown or conversation. Agents record explicit decisions without changing test evidence or requiring duplicate approval.
- Review the actual UI before code, revisit affected changes after fixes and refresh only reviewed Wiki pages. Improve discovery of the daily Skills in the source repository.
- Diagnose ambiguous acceptance IDs and missing sign-off evidence. Protect Markdown examples and active plans when archiving fails.

## 4.0.0 - 2026-12-16

- **Breaking CI change.** Generic UI placeholder matches are advisory in both `check taste` and `verify`. Keep required checks in a separate CI step for direct scans, or in `verify.commands` for verification. Read failures and failing project commands still fail. No CI files are rewritten.
- Separate skipped, unconfigured and executed commands. Track per-turn code changes alongside full workspace receipts, including non-ASCII renames. Distinguish actual host behavior from configuration and incidental messages.
- Bind acceptance evidence to individual criteria and preserve complete steps. Prefer independent read-only UI and code reviews within the existing delivery workflow, with one final human acceptance decision.
- Preserve explicit project settings, reject unsupported newer schemas before writes and recover reader selection with migration operations. Report observed project facts and possible knowledge gaps for review.
- Fix reader diagrams, resizing, status rendering and archives. Include plan-only source references in static and offline exports. Review `export-files.json` before sharing. Git-ignored reader documents may be included. Source exclusions continue to apply.

## 3.10.0 - 2026-12-15

- Start with installation in either README. Follow a single example in the new bilingual collaboration guide from a first idea through spec revisions, prototype review, task planning and acceptance.
- During setup, the agent adds the guide to the project Wiki. During upgrades, it reviews existing pages and keeps project-specific instructions in the relevant articles. The installer preserves the Wiki.
- Install two writing guides in the project language under `.lumine/writing-guides/`. The four daily Skills use them for documentation and interface text. No additional Skill or design tool is required.

## 3.9.1 - 2026-12-15

- Rename the reader view to **Project Plans**. Both Active and Archived open **Overview**. Each plan card shows just the title and status. Opening a plan hides the list and gives the details the full row. **Back to overview** returns to the same group.
- Use **Project Plans** and **Archived Plans** as default README titles. Guide agents to keep custom headings, descriptions and reading order when upgrading a project.
- Restart a running reader and refresh the page after upgrading. Export a new copy to use the updated layout offline.

## 3.9.0 - 2026-12-15

- **Upgrade notice.** Lumine now uses `README.md` as the only directory entry under `docs/`. It ignores `index.md` in navigation, task counts and acceptance records. After updating the global Skill, review each project’s upgrade proposal, preserve unique content from older files and repair links. Keep existing site entry points intact.
- Open the active or archived plan overview first, follow direct links into any plan and return to its group. Each plan tab opens its own overview when available. Add `design/README.md` with the first design.
- Order plans and their documents with lists or tables in the corresponding README index section. Unlisted items stay accessible. `plan check` warns about duplicate, broken and out-of-scope index links without changing the order or blocking on these warnings alone.

## 3.8.0 - 2026-12-15

- Use `yaml lumine` for structured views and `html lumine` for interactive canvases. Existing `lumine-view` and `lumine-html` blocks keep working alongside the new syntax. Plain YAML and HTML code samples stay inert.
- Keep the open document and canvas state intact when background summaries finish loading.
- Run `./.lumine/cli version` to see the project and global Skill versions without a network request. Use `--json` for scripts.

## 3.7.2 - 2026-12-14

- Correct upward branch arrowheads that ran along a box border. Test all four directions in live and offline diagrams and SVG downloads.
- Restore space between vertically adjacent flowchart groups in the live reader, offline exports and downloaded SVGs while keeping headings and nodes in place. Keep lines from showing through edge labels.
- Guide architecture readers from real system behavior to source locations. Use concrete diagram endpoints and dependency matrices to distinguish manifest declarations from value and type imports.

## 3.7.1 - 2026-12-14

- Prefer straight connectors and right-angle branches in reader flowcharts. Keep arrowheads perpendicular to rectangular targets, fix clipping with reduced motion, give group headings room and keep explicit Mermaid curves for paths that benefit from them.
- Use an optional inline `%% caption:` for a diagram's description. Move captions from document metadata into the Mermaid block to keep displaying them. Omitted captions no longer repeat the section title.
- Recognize diagrams with leading comments in search and layout checks. Distinguish runtime calls, source imports and declared dependencies. Use a table for dense dependency lists.

## 3.7.0 - 2026-12-14

- Ask the agent to export Lumine Reader or RepoWiki Reader for offline use, or download a ZIP from the live reader. Keep the extracted folder intact and double-click `index.html` to browse and search without a server.
- Use `wiki export --offline --out <new-dir>` to save the same snapshot directly. Existing `wiki export --out <dir>` output remains suitable for static HTTP hosting.

## 0.1.0 - 2026-06-01

- Initial public package for `lumine-harness`.
- Includes the canonical Agent Skill package, Codex plugin wrapper, and repo marketplace metadata.
- Supports harness adoption across workspace, full-stack, backend-only, frontend-only, and traditional project topologies.
