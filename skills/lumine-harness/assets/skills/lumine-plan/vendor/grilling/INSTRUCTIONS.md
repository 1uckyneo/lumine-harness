# Grilling — Lumine adaptation

Use this method for a requested stress test or for consequential uncertainty, conflicts or trade-offs. Work in the project language. Let the user finish sharing ideas before questioning them. Skip interviews for clear requests.

## Map the decisions

Build a **design tree** of goals, choices and their dependencies. Include exceptions, constraints and changes that cross module boundaries. Test assumptions against a concrete scenario. Distinguish what the system does today from what the user wants it to do.

Investigate facts from available files and tools yourself, delegating when useful and available. A pending fact delays only decisions that depend on it. The user owns product choices.

## Choose a round

The **frontier** contains all decisions whose prerequisites are settled. By default, choose a coherent group of ready questions, starting with decisions that shape the overall direction or unlock several branches. Adjust the size of each round to the trade-offs involved. Number related questions, give a recommendation and explain its consequences. Phrase each question so that a clear “yes” accepts that recommendation.

Follow changes of pace immediately. The user may want to pause, start with a particular topic, answer one question at a time or see everything at once. A full list includes deferred and dependent questions, with missing prerequisites identified. Do not demand an answer that relies on an unresolved choice.

## Carry decisions forward

After each reply, update the design tree. A partial answer settles only what it covers. Keep unanswered or ambiguous questions open. A bare “yes” with no clear referent, silence or a change of topic does not accept a group of recommendations. Distinguish suggestions, rejected options and postponed decisions. If the user reverses a rule, follow its dependencies and reopen only affected decisions. Point out any conflict with manual edits before resolving it.

Keep discussion-only and read-only work in chat, including proposed glossary and decision changes. Once authorized to document the plan, reread current files and merge decisions and material open questions into the existing `docs/plans/<plan-name>/specs/` or applicable `tasks/` before the next round. Preserve manual edits and original source material. Apply the bundled domain-modeling module within the same permissions. Resume from the latest files, decisions and outstanding dependencies without repeating settled questions or creating a separate interview database.

When the agreed scope is clear and has no unresolved prerequisites, present the shared understanding, any explicit deferrals and the proposed next action. Do not silently narrow scope to finish early. Use the existing Lumine stage handoff without adding a gate or repeating a valid confirmation. Answering questions or accepting recommendations alone does not authorize a stage transition, implementation, commit, push or release.
