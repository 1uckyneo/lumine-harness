# Bundled modules: source and adaptation

- Upstream: [https://github.com/mattpocock/skills](https://github.com/mattpocock/skills), commit `49dd158d1076134a641b33efb035946536778336`.
- Copyright (c) 2026 Matt Pocock. Distributed and adapted under the [MIT License](LICENSE).
- This directory is a Lumine-maintained adaptation of the complete `grilling` and `domain-modeling` instruction modules, including both domain formats. The upstream `grill-me` and `grill-with-docs` files are aliases that invoke these modules; they are not additional runtime dependencies.
- The shared vendor directory is distributed unchanged to either locale. The modules follow the project language. They are internal `lumine-plan` resources, not separately discovered Skills; module entries are named `INSTRUCTIONS.md` to avoid recursive `SKILL.md` discovery.

## Changes from the pinned originals

| File | Lumine changes |
|---|---|
| `grilling/INSTRUCTIONS.md` | Remove standalone Skill frontmatter. Preserve the design tree and track every ready question. Ask related questions in adaptive rounds by default and honor changes of pace. Scope interviews to material uncertainties or explicit requests. Preserve numbered recommendations, scoped “yes” answers, unresolved facts and shared understanding. Revisit dependencies after reversals, merge authorized updates into current specs or tasks and reuse Lumine stage handoff. |
| `domain-modeling/INSTRUCTIONS.md` | Remove standalone Skill frontmatter; route language, context maps, and important decisions into existing authoritative material or `docs/repowiki/`; ordinary product answers into `specs/` and implementation choices into `tasks/`; preserve all challenges, edge cases, code checks, immediate term capture, pure glossary, and all three ADR gates. Apply the same pace and write permissions as grilling, including discussion-only sessions. Add pure-Markdown evidence, lifecycle, supersession, and affected-acceptance handling. |
| `domain-modeling/GLOSSARY-FORMAT.md` | Preserve concise domain-only definitions, Avoid synonyms, grouping, and complete context-map relationships; replace default root file layout with lazy existing/RepoWiki topics and pure-Markdown provenance. |
| `domain-modeling/ADR-FORMAT.md` | Preserve the short paragraph format, optional useful context, all three gates, and all qualifying examples; adapt storage, identity, lifecycle, and evidence to `docs/repowiki/decisions/` without another parallel ADR tree. |
| `LICENSE` | Unchanged upstream MIT text. |

To inspect the exact diff against upstream, compare these adapted files with the pinned commit above; no network access is needed at runtime. Never silently overwrite human customizations inside a target project during upgrades.
