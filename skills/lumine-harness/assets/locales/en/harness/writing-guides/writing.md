# Writing project documentation

Start with the reader’s task. Someone checking a rule needs different details from someone reviewing a proposal or reproducing a bug. For a small edit, check the meaning of the changed text in context.

## Check the facts first

- Compare the supplied material, confirmed decisions and available implementation. Distinguish current behavior, proposed changes and open questions. In a new project, start with the user’s problem. Leave the stack and engineering conventions open until there’s a basis for them.
- Match the project’s terminology and UI labels. Keep API names, commands, paths and symbols exact. If an example depends on a file, name the attachment or give an accessible relative path. Separate shell commands from messages to the agent.
- Check who can do what, under which conditions and with what effect. Preserve versions, numbers, units, measurement scope and qualifications such as “only,” “at least” and “may.” Flag conflicting sources and explain which decision they affect.

## Follow one rule through the documents

Suppose people can join a waitlist when an event is full. A waitlist entry takes no seat. Each document answers a different question, so the full rule only needs one home.

| Document | Reader’s question | Example |
| --- | --- | --- |
| Specs in `specs/` | What can we test? What’s undecided? | After joining a full event’s waitlist, the user can see their entry. The registration count stays the same. Should a cancellation automatically promote the next person? |
| Design notes in `design/` | What should I compare? | Try joining the waitlist in both prototypes. Can you tell that you’re still waiting for a seat? Record the approved interaction and a link in the spec. |
| Tasks in `tasks/` | What needs to change? How will I know it works? | Separate waitlist entries from confirmed registrations in the registration service. Test that joining a full event’s waitlist adds one entry and leaves the registration count unchanged. Include actual files and dependencies in the task. |
| Evidence in `validation/` | What did we observe? What’s unverified? | The full-event test passed. After refresh, the page still showed “On waitlist” and the same registration count. Mobile remains untested. Report these results only if observed. |
| User guide | How do I use the released feature? | If the event is full, select “Join waitlist.” The “On waitlist” status means you’re waiting for a seat. |

In RepoWiki, put expected outcomes and troubleshooting tips next to the relevant steps. Explain architecture by tracing a real request or data flow to its source. Document when a decision applies, why the team made it and what it costs. In incident reports, distinguish symptoms, confirmed causes and hypotheses.

## Read the result in context

“Handle registration status change notifications” leaves the recipient and trigger unclear. If the team has confirmed the rule, write “When someone cancels, email an invitation to the first person on the waitlist.” If the notification channel is undecided, leave the question open.

Keep clear sentences. Cut repeated headings, internal discussions and irrelevant background. When polishing prose, preserve the structure, document `id`, links, index order and task progress. In a review, locate each issue, describe the likely misunderstanding and suggest an edit.
