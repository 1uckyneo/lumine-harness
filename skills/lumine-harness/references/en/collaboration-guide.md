# Lumine Collaboration Guide

“Can people still sign up when the event is full?” You can start with a question like this even if you have an empty project, no Wiki and no technology choices yet.

This guide follows a fictional event registration page. You can revise a decision at any point in the conversation without naming a Skill. If you already have a plan, start with the part you want to change.

## Start with the idea and leave room for questions

> **You**　I want people to register while there are places left and join a waitlist once the event fills up. I haven't figured out what to do when someone cancels. Let's talk it through first. Don't create files yet.
>
> **Agent**　Lin is first on the waitlist. Someone cancels. Should Lin get the spot automatically, or should we ask whether Lin can still attend?
>
> **You**　Ask first, but don't make everyone else wait indefinitely. Write this up as a proposal and list the open questions separately.

Two people can agree on “a waitlist” and mean different things. Ask for a concrete example. Who has to wait, for how long, and who decides what happens next?

Before setup, you can review a draft in chat. Once Lumine is set up, the agent can save a plan in the project. Say “Open Lumine Reader,” select the plan in **Project Plans** and open its specs. Here is an excerpt from the first draft.

| Agreed | Still open |
| --- | --- |
| Register directly while places are available. Offer the waitlist when full. | Who gets the next available spot? |
| Ask the next person to confirm when a spot opens up. | How long do we hold it? What happens if they don't reply? |

## Revise the spec until you can test it

> **You**　Go in the order people joined. Give the first person 30 minutes to confirm, then move to the next person. Add the example to the spec.
>
> **Agent**　If Lin declines after five minutes, should we still wait the full 30 minutes?
>
> **You**　No, invite the next person immediately. And nobody else should be able to claim the spot while Lin is deciding.
>
> **Agent**　An invitation goes out at 14:00. Lin reads it at 14:08. When does it expire?
>
> **You**　At 14:30. Start the clock when the invitation goes out. Add that to the spec. The other rules look right. Let's look at the screens next.

The agent updates the same spec. In this example, the spec index in `docs/plans/event-registration/specs/README.md` links to the registration rules.

| Situation | Expected result |
| --- | --- |
| A place opens at 14:00. Lin gets an invitation immediately. Xu is next. | The spot is held for Lin. Nobody else can book it. |
| Lin declines at 14:05. | Invite Xu at 14:05. Xu has until 14:35 to confirm. |
| Alternatively, Lin never replies. | Invite Xu at 14:30. Lin can no longer claim the spot. |

When reviewing a spec, pick a tricky case and check whether two people reading the rules would predict the same outcome.

You can go through several drafts. **Confirm the latest scope, rules and acceptance criteria before implementation.** If a technical choice affects cost or user experience, such as paying for text messages, ask about the trade-offs before deciding.

## Try the interaction when there is a design decision

> **You**　Please design a clickable mobile prototype. I'd like to try registering when a spot is available and joining the waitlist when the event is full. I'm worried people will think they have a spot when they're only on the list.

In the design preview, try both paths. Imagine tapping “Join waitlist” and seeing “Submitted.” Explain what you still need to know.

> **You**　I can't tell whether I can attend. Please make the two outcomes distinct. When it's my turn, show the exact time I have to respond by.

| Action | Revised screen |
| --- | --- |
| Register for an available place | Registration confirmed. Your spot is reserved. |
| Join the waitlist | You're on the waitlist. You don't have a spot yet. |
| Open the 14:00 invitation at 14:08 | Please respond by 14:30. Choose “Confirm attendance” or “Decline spot.” |

> **You**　That clears it up. Update the spec with these three outcomes and the deadline, and link to the prototype.

The agent records the agreed behavior and wording in the spec and keeps the prototype in `design/`. Teams can also use [Open Artifacts](https://open-artifacts.ai/). Teammates without that tool can follow the spec and shared design files. Skip the preview when there are no interface or interaction choices to make.

## Review the tasks and decide when to start

> **You**　I approve this spec. Break the work into tasks and show how to check each one. Let me see the list before you change any code.
>
> **Agent**　I'd start with the registration and waitlist screens, implement the invitation rules next, then test everything together.
>
> **You**　I'm most worried about giving the same spot to two people. Put the invitation rules and their tests first. Connect the screens once those tests pass.

Here is part of the revised list. Actual tasks identify files once the team has picked a stack. If that decision is still open, ask the agent to compare viable options first.

- [ ] Handle confirmation, refusal and timeout in the invitation logic. Test all three outcomes for Lin.
- [ ] Add a case where Xu has claimed the spot and Lin opens the old invitation. Lin must be unable to confirm.
- [ ] Show separate mobile states for registered, waitlisted and awaiting confirmation. Check that the deadline is 30 minutes after the invitation was sent.

The task list lives in `tasks/`. Review the order, scope and completion criteria before giving the go-ahead.

> **You**　Start development in that order. Run the invitation tests before connecting the screens.

If you explicitly ask to start straight after reviewing a spec or prototype, the agent still records the tasks first. It pauses if that reveals a wider scope, destructive changes or new risks. Otherwise, it can proceed within the agreed scope.

## Check the evidence behind each result

When a change affects the UI, the agent normally checks the current build, fixes defects and retests before reviewing code. Code fixes that affect UI get a UI recheck followed by review of the new diff. Both reviews prefer independent read-only reviewers. The agent discloses gaps in review or live testing. You need not approve intermediate steps.

> **You**　Do we know that Lin and Xu can't both get the spot? Separate what you tested from what we still need to check.

Suppose the first report says “Registration verified” and includes only a screenshot of the waitlist message. Ask for a breakdown in `validation/README.md`.

| Check | What we know |
| --- | --- |
| Browser | The screenshot says “You don't have a spot yet.” It doesn't show submission or what happens on refresh. |
| Automated tests | The report doesn't include the old invitation test. We can't tell whether the spot could be assigned twice. |
| Project knowledge | Update the registration article once the behavior is confirmed. |
| Human acceptance | Awaiting your review. |

> **You**　Find the test for the old invitation and run it if needed. Show me what both people see and the final attendee list.

Compare the results with the spec. Lin’s old invitation should have expired. Compared with the moment the spot opened up, the only new attendee should be Xu. This case only covers reuse of an expired invitation. Try both paths yourself. If something differs, describe the step and what you expected.

Edit `validation/README.md` directly or tell the agent “Registration passes. I haven’t tried the waitlist yet,” then “I tried the waitlist. That passes too.” The agent records each decision and its evidence without changing other items or test results. You can also accept everything at once.

> **You**　I've checked those cases and accept the result. Update the project Wiki with the final rules and archive the plan.

Once your decisions cover the delivery, no further sign-off is needed. The agent updates RepoWiki with the lasting rules and instructions, then moves the plan to `docs/plans/archive/`. For today's rules, read the Wiki. To see how the team tested refusals and timeouts, consult the archived plan.

## Everyday requests

| Goal | What you can say |
| --- | --- |
| Use a draft | Compare the attached `Registration notes.md` with `docs/references/registration.md`. List the conflicts and let me decide. |
| Revisit an agreement | I'm considering a 15-minute limit. Identify affected specs, prototypes, tasks and tests. Wait for my approval before editing. |
| Resume work | Check the registration tasks and recent changes. Where did we leave off? What's unresolved? |
| Diagnose only | The next person didn't get an invitation after someone declined. Investigate and report back without changing code. |
| Fix a typo | Correct the typo in the waitlist message. Keep all other wording and behavior unchanged. |
| Review the impact | List the project articles this code change may affect. |
| Check progress | Open Lumine Reader so I can check registration tasks. |
| Read offline | Export an offline copy of Lumine Reader and tell me which file to open. |

Substitute the actual attachment names and paths. For a small fix, describe the change and what to leave alone.

### Where is the plan?

| Stage | Value | Meaning |
| --- | --- | --- |
| Draft | `draft` | The idea is still taking shape. |
| Spec review | `spec-review` | Check scope, rules and acceptance criteria. Newly created plans start here by default. |
| Design review | `design-review` | Review the prototype or interaction details. |
| Tasks ready | `tasks-ready` | Check the work proposed for implementation. |
| In progress | `in-progress` | Development or verification is underway. |
| Verified | `verified` | Automated, runtime and knowledge checks are complete. Human review is pending. |
| Archived | `archived` | The plan was moved to the archive. See validation records for acceptance and knowledge updates. |

### What does each check mean?

| Result | Value | Meaning |
| --- | --- | --- |
| Passed | `passed` | Evidence shows this check met expectations. |
| Failed | `failed` | The observed result differed from expectations. |
| Pending | `pending` | Waiting for execution or confirmation. |
| Unverified | `unverified` | The evidence or environment is insufficient. |
| Approved | `approved` | Reserved for explicit human acceptance. |
| Not applicable | `na` | The check doesn't apply. Record why. |
