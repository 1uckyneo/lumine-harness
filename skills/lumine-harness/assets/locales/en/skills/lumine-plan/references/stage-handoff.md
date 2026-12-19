# Stage handoff and confirmation

Users can discuss, revise, approve and start work in one conversation. Select the appropriate Skill based on the request and current stage. Scoped fixes, rule maintenance, questions and read-only investigations need no plan package. Diagnose without editing code when diagnosis is the only request.

## Before implementation

When authorized to document a new feature, cross-module change or architecture change, use `docs/plans/<plan-name>/`. Review in chat or run `./.lumine/cli wiki reader start` and open Project Plans in **Lumine Reader** (`?view=plans`).

1. Revise `specs/README.md` and `specs/<module-spec>.md` against available sources and existing behavior. Keep discussion-only requests in chat. Separate agreed rules from open questions after each round. Users may edit the files directly, so reread affected sections before continuing. Check that the user has confirmed the goals, scope, key choices and acceptance criteria before development. A partial confirmation leaves other open choices undecided.
2. When the user needs design work, continue with `lumine-design` in the same conversation. Explain where to review the design system, screens or prototype and what users can try. Record agreed interactions, states and `../design/...` links in the module spec. Update the design alone for visual changes that leave requirements intact. When a rule changes, update affected acceptance criteria and existing tasks. Design approval alone does not authorize integration with the application.
3. Record task order and dependencies in `tasks/README.md` and concrete file changes and checks in the phase files `tasks/<task-name>.md`. If the user says “Break this down so I can review the tasks,” deliver the tasks and wait for feedback before implementing.
4. Complex, cross-module or high-risk work normally involves separate reviews of specs, relevant designs and tasks. If the user has reviewed the proposal and explicitly says “Go ahead and build this version,” document the tasks first. If no new risks emerge, proceed to `lumine-run` without requesting duplicate approval.

## When to reopen a decision

Within approved scope, handle implementation, tests, `./.lumine/cli verify` and revisions to RepoWiki independently. Pause affected work and explain the impact and choice required when any of these occurs.

- A business question that the available material cannot answer affects scope or acceptance.
- A new decision or manual edit changes a rule and the existing authorization may not cover it. Clarify only the affected scope.
- Planning or implementation reveals an unauthorized breaking change, data migration, remote write, user-level configuration change or production deployment.
- Repeated verification failures require a design decision or a different approach.

Record automated, runtime, knowledge and human acceptance separately in `validation/README.md`. The user may sign off in Markdown or chat, together or item by item. Follow `lumine-run` to record only explicit user decisions. Once acceptance covers the delivery, skip duplicate confirmation, update the relevant RepoWiki pages by content type, review the document structure and run `./.lumine/cli plan archive <plan-name>`. After a successful archive, follow `lumine-run` to update both plan indexes.
