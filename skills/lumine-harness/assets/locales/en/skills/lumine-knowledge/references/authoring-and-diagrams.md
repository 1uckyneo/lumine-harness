# RepoWiki Authoring, Naming & Diagram Standards

This standard governs both initial RepoWiki creation and incremental updates. The goal is to let human engineers understand system topology, architecture boundaries, product features (`features/`), and exact source code entry points in minutes.

## 1. Pure-Markdown Layout & Naming

1. **100% Pure `.md` under `docs/repowiki/`**: Store only Markdown pages inside `docs/repowiki/`—no JSON, scripts, or images. Optional navigation belongs in `.lumine/wiki-navigation.json`; file and symbol fingerprints belong in `.lumine/wiki.lock.json`.
2. **Four Fixed Lowercase Category Folders (Living Architecture + Decision Records)**:
   - `docs/repowiki/README.md`: project overview, system context diagram, and reading map (never paste raw `package.json` dependency dumps into overviews or `html lumine` cards).
   - `docs/repowiki/features/`: current product capabilities and business rules ("what the product does").
   - `docs/repowiki/architecture/` explains how the system works today. Document module boundaries, runtime flows, data and file processing, task scheduling, state changes and local trade-offs. Keep these pages current as implementation changes.
   - `docs/repowiki/decisions/`: cross-module, long-term, selection, or counter-intuitive global ADRs and known limits ("why we chose A over B"), recording supersession history and linking to `architecture/`—never dump architectural mechanisms here (small repos may keep ADRs inline in `architecture/`; early projects may include a concise locked tech-stack table alongside selection ADRs).
   - `docs/repowiki/guides/`: development setup, runbooks, and engineering standards.
3. **Clear, Consistent Names**: Use short noun phrases that stay consistent within each folder (`architecture/`, `decisions/`, `guides/`, `features/`), keep the filename stem aligned with Frontmatter `title`, and avoid internal framework jargon (such as "9 pillars") in business-facing RepoWiki prose (`pillars:` remains a Frontmatter machine key only). Avoid `< > : " / \ | ? *`, control characters, trailing spaces/dots, and Windows reserved names. Keep stable Frontmatter `id` and `.lumine/wiki-aliases.json` entries across renames.

## Help readers trace behavior and limits

Start with a question someone taking over the software would ask. Extend existing articles where useful. Choose relevant questions for the project.

- **Where is each technology used?** Link from the overview or navigation to an explanation of module responsibilities, actual calls, customizations and runtime requirements. Distinguish manifest constraints, lockfile resolutions, imports and observed versions. A dependency or wrapper alone does not prove integration. Leave undecided choices open.
- **What changes after an action?** Trace a user action or background job through permissions, failure and recovery. For persistent data, explain how records and files relate, who can access them, when they are removed, what can be rebuilt and what must be migrated or restored together. Link to the runbook.
- **When could it fail?** Describe known limits next to the mechanism. State the conditions, consequences and verification steps for potential risks. Servers with separate local directories may fail to read each other's uploads. Shared storage is an option to evaluate. Record a long-term decision only when confirmed.

Declare `pillars` only for questions the text answers. The Reader links to the first current non-overview article in navigation order that explicitly declares `tech-stack`. Declarations, fingerprints and page length cannot establish completeness.

## 2. Planning and checking documentation coverage

1. Run `./.lumine/cli wiki blueprint --json` to inspect the repository, key modules and declarations and possible matches across nine topics. Check dependency versions against manifests and lockfiles. Show only relevant dependency relationships on overview pages and `html lumine` canvases.
2. **Topic & Navigation Planning**: Map applicable topics (`overview`, `structure`, `tech-stack`, `architecture`, `features`, `data-model`, `interfaces`, `decisions`, `operations`) into `.lumine/wiki-navigation.json`. Skip `not_applicable` topics rather than creating empty stubs.
3. **Source-Anchored Writing**: Keep minimal Frontmatter (`id`, `title`, `summary`, `question`, `pillars`, optional `relations`/`watch`) with zero trailing machine JSON blocks. Link specific behavior to a symbol such as `[load](source://src/file.ts#load)` or a precise range, especially in files over 300 lines. Map responsibilities to source links in a table or `codemap`. A file index can open whole files. Avoid duplicate indexes and confirm each destination explains the behavior.
   - Check what question each neighboring page answers. Link business rules, implementation and operational risks across pages. Cite evidence for decisions and leave unknown reasons open.
4. **Review and refresh.** Run `./.lumine/cli wiki sync <doc-id> ...` for reviewed pages only. Reserve `--all` for a complete review. Run `./.lumine/cli wiki audit` and resolve broken source and diagram references. Use judgment on missing topics, dense text and other warnings. Check that a new reader can answer the page’s question and follow its links.

## 3. Architecture diagrams, dependency tables, and short labels

Give each diagram one question. Show ownership or dependencies in a relationship diagram and sequence or branching in a flowchart. When entry points and paths vary independently, list combinations in a table first. Draw a single action with multiple effects as one step. Explain shared constraints once beside the diagram. Include exceptions that change the outcome.

At article width, follow each condition, loop and join to its destination. Check type size, arrowheads, labels and group titles for overlaps. Try a vertical layout or separate questions if a long chain is too wide. Zoom in for details and check offline output when relevant. Static counts cannot verify routing or meaning.

1. **Start with the reader’s question.** Start the overview with the system’s purpose, key actors and how they work together. Point readers to code by development task. When describing module responsibilities and boundaries, identify direct dependencies and pending integrations. For runtime behavior, trace a specific request or asynchronous job to its outcome, distinguishing user entry points from background processes. Choose sections or pages as needed and cross-link them. Add a diagram only when it answers a new question.
2. **Make dependencies verifiable.** Use the title or text to distinguish design relationships, manifest declarations, source imports (flag type-only imports), and actual calls. Verify each independently. Never infer calls from declarations or imports. If lines crowd the diagram, focus on one module or scenario, state the scope, and link to a matrix or table listing all direct dependencies by consumer. Explain the axes, scope, status labels and symbols for missing values next to the table, including on narrow screens. Reuse an `html lumine` canvas if readers need to switch modules or scenarios.
3. **Keep real objects visible.** Connect verifiable entities in architecture and dependency diagrams. When grouping by role, use `subgraph` and keep each member’s name visible. Never substitute “all” or a count for the nodes. Give the name then the role in up to two lines, 24 characters per line and 42 in total. Leave ports, stack details, and progress in the prose. Use parentheses or separate tags in `codemap` and `metrics` labels instead of joining phrases with a middle dot.
4. **Show relationships directly.** Point solid arrows from consumers to their dependencies. Label conditions and actions on the line, as in `A -->|valid| B`. Label dashed lines too. For optional background, write `%% caption: One sentence` on its own line inside the RepoWiki Mermaid block. Captions do not control layout.
5. **Adjust the layout first.** Use `flowchart TB` for layers and `flowchart LR` for sequences where practical. Prefer horizontal or vertical lines with as few right-angle turns as possible. Enter each target perpendicular to its border. If lines overlap or cross text, adjust the direction, node order, or grouping. When a curve makes a branch or loop easier to trace, use `linkStyle 0 interpolate basis` after the edges to curve just the first edge. Indices start at zero. Recheck them after changing edge order or count. Keep diagram and node IDs used by walkthroughs.

## 4. Anti-Wall-of-Text & 5-Color GFM Alerts

- For `WALL_OF_TEXT`, read the flagged paragraphs together. Use lists for steps, tables for conditions, and Mermaid, `yaml lumine` or `html lumine` for complex relationships. Add task links to long references. Split topics when readers can use them independently.
- Use pure Markdown 5-color GFM Alerts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`) for key takeaways, invariants, and hazards—never hand-written inline `<div style="...">`, and never stack or nest alerts.
- Keep `AGENTS.md`-authorized engineering standards intact; ordinary knowledge synchronization must never weaken standards or turn confirmed terms into proof of implementation.
