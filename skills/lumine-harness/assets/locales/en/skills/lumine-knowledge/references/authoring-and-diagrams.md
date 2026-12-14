# RepoWiki Authoring, Naming & Diagram Standards

This standard governs both initial RepoWiki creation and incremental updates. The goal is to let human engineers understand system topology, architecture boundaries, delivered product features (`features/`), and exact source code entry points in minutes.

## 1. Pure-Markdown Layout & Naming

1. **100% Pure `.md` under `docs/repowiki/`**: Store only Markdown pages inside `docs/repowiki/`—no JSON, scripts, or images. Optional navigation belongs in `.lumine/wiki-navigation.json`; file and symbol fingerprints belong in `.lumine/wiki.lock.json`.
2. **Four Fixed Lowercase Category Folders (Living Architecture + Decision Records)**:
   - `docs/repowiki/README.md`: project overview, system context diagram, and reading map (never paste raw `package.json` dependency dumps into overviews or `lumine-html` cards).
   - `docs/repowiki/features/`: delivered product capabilities and business rules ("what the product does").
   - `docs/repowiki/architecture/`: living current-state architecture ("how the system is structured and works today")—module boundaries, runtime flows, pipelines, state machines, and local single-module trade-offs; add or expand docs as new mechanisms land.
   - `docs/repowiki/decisions/`: cross-module, long-term, selection, or counter-intuitive global ADRs and known limits ("why we chose A over B"), recording supersession history and linking to `architecture/`—never dump architectural mechanisms here (small repos may keep ADRs inline in `architecture/`; early projects may include a concise locked tech-stack table alongside selection ADRs).
   - `docs/repowiki/guides/`: development setup, runbooks, and engineering standards.
3. **Clear, Consistent Names**: Use short noun phrases that stay consistent within each folder (`architecture/`, `decisions/`, `guides/`, `features/`), keep the filename stem aligned with Frontmatter `title`, and avoid internal framework jargon (such as "9 pillars") in business-facing RepoWiki prose (`pillars:` remains a Frontmatter machine key only). Avoid `< > : " / \ | ? *`, control characters, trailing spaces/dots, and Windows reserved names. Keep stable Frontmatter `id` and `.lumine/wiki-aliases.json` entries across renames.

## 2. Four-Stage Authoring Pipeline & 9 Documentation Topics

1. **Fact Discovery**: Run `./.lumine/cli wiki blueprint --json` first to inspect real repository topology, locked dependency versions, major modules, and 9-topic coverage. Never guess versions or skip major source directories, and never dump raw manifest scan lists straight into human overview cards.
2. **Topic & Navigation Planning**: Map applicable topics (`overview`, `structure`, `tech-stack`, `architecture`, `features`, `data-model`, `interfaces`, `decisions`, `operations`) into `.lumine/wiki-navigation.json`. Skip `not_applicable` topics rather than creating empty stubs.
3. **Source-Anchored Writing**: Keep minimal Frontmatter (`id`, `title`, `summary`, `question`, `pillars`, optional `relations`/`watch`) with zero trailing machine JSON blocks. Link code directly with `[symbolName](source://path/to/file.ts#symbolName)`; always use `symbol` or exact line ranges for files over 300 lines.
4. **Quality Audit & Cold-Start Review**: Run `./.lumine/cli wiki sync --all` and `./.lumine/cli wiki audit` to clear blocking errors (`SOURCE_SYMBOL_MISSING`, `DIAGRAM_NODES_UNMATCHED`) and high-priority warnings (`PILLAR_MISSING`, `WALL_OF_TEXT`, `DIAGRAM_DENSE_UNLAYERED`, `ARCHITECTURE_MISSING_CODEMAP`, `DOC_TOO_BROAD`).

## 3. Mermaid diagrams and short labels

Lumine Reader renders Mermaid offline and sets the default flowchart paths and spacing around group titles. When creating or updating a diagram, trace each arrow from source to target.

1. **Choose the scope.** Show key dependencies in the overview, state its scope, and link to the details. If lines crowd the diagram, show app-to-package and package-to-package dependencies separately. Group only consumers with identical direct dependencies and name each member. For complex graphs, list all direct dependencies in one table on the detail page, one row per consumer. Distinguish user entry points, runtime calls, source imports (including type-only imports) and manifest declarations. Check each against its own evidence. Readers must be able to verify relationships without a caption.
2. **Group by responsibility.** Prefer `flowchart TB` for layers and `flowchart LR` for sequences. Use `subgraph` for eight or more nodes. Split diagrams over 12 nodes into an overview and focused diagrams.
3. **Name the node, then its role.** Use up to two lines, 24 characters per line and 42 in total. Leave ports, stack details, and implementation status in the prose. Use parentheses or separate tags in `codemap` and `metrics` labels instead of joining phrases with a middle dot.
4. **Show relationships directly.** Point solid arrows from consumers to their dependencies. Label conditions and actions on the line, as in `A -->|valid| B`. Label dashed lines too. For optional background, write `%% caption: One sentence` on its own line inside the RepoWiki Mermaid block. Captions do not control layout.
5. **Adjust the layout first.** Prefer horizontal or vertical lines with as few right-angle turns as possible. Enter each target perpendicular to its border. If lines overlap or cross text, adjust the direction, node order, or grouping. When a curve makes a branch or loop easier to trace, use `linkStyle 0 interpolate basis` after the edges to curve just the first edge. Indices start at zero. Recheck them after changing edge order or count. Keep diagram and node IDs used by walkthroughs.

## 4. Anti-Wall-of-Text & 5-Color GFM Alerts

- Break sections exceeding 1,200 characters of unbroken prose with subheadings, tables, Mermaid diagrams, `lumine-view` blocks (`codemap`, `decision`, `comparison`, `tabs`, `steps`), or inline `lumine-html` canvases.
- Use pure Markdown 5-color GFM Alerts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`) for key takeaways, invariants, and hazards—never hand-written inline `<div style="...">`, and never stack or nest alerts.
- Keep `AGENTS.md`-authorized engineering standards intact; ordinary knowledge synchronization must never weaken standards or turn confirmed terms into proof of implementation.
