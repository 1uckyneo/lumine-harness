# Writing project documentation

Start with the reader’s task. Someone checking a rule needs different details from someone reviewing a proposal or reproducing a bug. For a small edit, check the meaning of the changed text in context.

## Check the facts first

- Compare the supplied material, confirmed decisions and available implementation. Distinguish current behavior, proposed changes and open questions. In a new project, start with the user’s problem. Leave the stack and engineering conventions open until there’s a basis for them.
- Match the project’s terminology and UI labels. Keep API names, commands, paths and symbols exact. If an example depends on a file, name the attachment or give an accessible relative path. Separate shell commands from messages to the agent.
- Check who can do what, under which conditions and with what effect. Preserve versions, numbers, units, measurement scope and qualifications such as “only,” “at least” and “may.” Flag conflicting sources and explain which decision they affect.

Use terms readers would search for in headings. Historical plans describe earlier goals. Cite separate evidence for implementation, testing, human acceptance and deployment, with version and scope. Distinguish declared dependencies, actual call sites and observed deployment settings. For a risk, state the conditions, impact and how to check it. Keep options separate from decisions already made.

## Write for the reader’s question

Keep the full rule in one place and reference it elsewhere. Each row is an independent example. Use verified project facts in the actual document.

| Document | Reader’s question | Example |
| --- | --- | --- |
| Specs in `specs/` | What can we test? What’s undecided? | Guests have read-only access. Download permissions are undecided. |
| Design notes in `design/` | What should I try? | After clearing filters, can you tell which conditions were removed? |
| Tasks in `tasks/` | Where should I make the change? What should I test? | Validate the port range in `src/config.ts`. Test the upper limit and the next value above it. |
| Evidence in `validation/` | What did we observe? What’s unverified? | The list kept its order after signing back in on desktop. Mobile remains untested. |
| User guide | What do I need to use this feature? | Members with import permission can download the template and fill in the columns listed in the first row. |

In RepoWiki, put expected outcomes and troubleshooting tips next to the relevant steps. Explain architecture by tracing a real request or data flow to its source. Document when a decision applies, why the team made it and what it costs. In incident reports, distinguish symptoms, confirmed causes and hypotheses.

Start with the usual path, then explain when the outcome changes. Compare conditions in a table, show steps and loops in a flowchart, and use a relationship diagram for ownership. Put exceptions beside the affected step. At article width, check that readers can read each label and follow each branch to its outcome.

## Read the result in context

“Handle permission errors” leaves the actor and outcome unclear. If verified, write “When a read-only member submits changes, the API returns 403 and leaves the data intact.” Leave unconfirmed behavior open.

Keep clear sentences. Cut repeated headings, internal discussions and irrelevant background. When polishing prose, preserve the structure, document `id`, links, index order and task progress. In a review, locate each issue, describe the likely misunderstanding and suggest an edit.
