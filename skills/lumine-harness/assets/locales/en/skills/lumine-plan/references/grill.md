# Bundled grilling and writeback

<!-- LH-GRILL-01 -->
Whether the user starts with rough chat rules, a one-line full-proposal request, or existing internal/external draft files, read this Skill's [complete grilling module](../vendor/grilling/INSTRUCTIONS.md) whenever the user requests stress-testing or when consequential ambiguity, conflict, or trade-offs affect product direction, acceptance, entity boundaries, or implementation choices. When changing terminology, entity relationships, context boundaries, or enduring decisions, read [complete domain-modeling](../vendor/domain-modeling/INSTRUCTIONS.md) and the relevant format. Merely consuming existing vocabulary means reading its authoritative material, not starting a modeling interview. Do not run unnecessary interviews when requirements are already clear.

These complete adapted modules are bundled in the distribution. Do not invoke a global same-name Skill, require another installation, or fetch upstream during use. Consult the [source, license and adaptation notes](../vendor/SOURCE.md) only for maintenance and provenance.

<!-- LH-GRILL-02 -->
- **Listen first, then group questions.** Let the user finish. Map goals, modules and dependencies across messages and drafts. Investigate facts directly or delegate when useful. Pause only the questions that depend on missing facts. By default, choose a related group of ready questions that shape direction or affect several modules. Number them and explain each recommendation and its consequences. Use no fixed batch size.
- **Follow the user’s pace.** Switch immediately to one question at a time, a specific topic or a pause when asked. A full list includes deferred and dependent questions with their prerequisites. Keep progress across changes of pace. A partial reply settles only what it covers. Keep unanswered questions, deferrals, rejected choices and tentative ideas distinct. Silence or an ambiguous “yes” does not approve a batch.
- **Review each change.** In discussion-only or read-only work, present conclusions and uncertainties in chat without changing files. Once authorized, merge decisions and remaining material questions into the existing spec or applicable task before the next round. When a decision changes, follow its dependencies through rules, acceptance criteria, designs and existing tasks. Flag invalid assumptions and preserve unaffected decisions.
- **Resume from current material.** Before resuming or writing, reread the relevant files and approval evidence. Preserve manual edits. Clarify only material conflicts that remain ambiguous. Recover open questions and dependencies without repeating settled questions or keeping a separate interview log. If a conversation left no accessible record, ask for the missing key decisions.

<!-- LH-GRILL-03 -->
| Settled content | Authoritative home |
|---|---|
| Product goals, behavior, scope, business rules, acceptance and ordinary product choices | Active plan package `specs/<module-spec>.md` |
| This implementation's phased approach, file edits, technical choices, and verification order | Active plan package `tasks/<task-name>.md` |
| Resolved shared terms, Avoid synonyms, entity boundaries and multi-context relationships | `docs/repowiki/` domain-language topic/stable section, or existing equivalent authoritative material |
| Important enduring decisions satisfying all three gates: hard to reverse, surprising without context, and genuine alternatives | `docs/repowiki/decisions/` topic/stable section, or an existing equivalent decision record |
| Verified implementation and actual validation results | Relevant `docs/repowiki/` implementation topic and `validation/README.md`; a product decision is not proof of implementation |

Ordinary replies do not need to meet the enduring-decision gate to be recorded. Keep product-relevant technical constraints in `specs/` during the product stage without prematurely expanding `tasks/`. Reuse equivalent existing material, create RepoWiki topics/sections only when useful, and do not default to empty records, root glossaries, `docs/domain/`, `docs/decisions/`, or `docs/adr/`. Link terms and enduring decisions from `specs/` and `tasks/`; preserve formation evidence, identity and replacement relationships in durable records. The bundled domain-modeling module provides the formats.

<!-- LH-GRILL-04 -->
Follow RepoWiki's pure-Markdown, symbol-anchoring, and `proposed/current/historical` status contract. Confirmed language and decisions may be current valid records; this does not mean the corresponding feature is implemented. When a domain/decision change affects product behavior or acceptance meaning, update the affected `specs/` and AC text and reassess that confirmation scope. Editing only a linked RepoWiki page does not update the acceptance baseline.

Once material decisions and facts for the proposed scope are settled, summarize the shared understanding, explicit deferrals and next step. Never silently narrow scope to finish early. Combine this with the flexible handoff in [Stage handoff](stage-handoff.md), without another approval gate. Answers, accepted recommendations and writeback do not authorize stage transitions; do not repeat a still-valid confirmation for the same scope.
