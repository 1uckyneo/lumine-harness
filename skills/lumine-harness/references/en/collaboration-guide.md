# Lumine Collaboration Guide

Lumine Harness helps you build and maintain software with a coding agent. You can start with a collection of rough ideas or a single error message. The project keeps the decisions, designs, tasks and verification results that you'll need again. Open the same project to pick up where you left off with a teammate or a new agent.

## Start with the work you want to do

Open the project directory. Describe your goal and how far the agent can go this time. You can start designing a product even if you have no code, documentation or technology choices yet.

| Starting point | What you can say |
| --- | --- |
| A new product | I want a travel journal that works in the mountains without a signal. I have a few more ideas. Let me finish before we sort them out. Don't create files yet. |
| An unfamiliar project | Walk me through a real screen. Show me the code that handles the request, checks permissions and stores the data. |
| A bug | The list sometimes goes blank when I change filters. Reproduce it and check the request parameters and the server query. Just diagnose it for now. |
| A refactor | The save function keeps growing. Find its callers, suggest two ways to split it up and explain how we'd check that the behavior stays the same. |
| Slow performance | Measure the first page load. Break down time spent on requests and rendering so we have a baseline before changing anything. |
| A review | Review these changes for access control, repeated submissions and compatibility with existing data. Give me steps to reproduce any issues. Don't edit the code. |

For a question or diagnosis, the agent stops after reporting what it found. When you're ready, follow up with “Fix the cause we just identified and add a regression test. Keep everything else working as it does today.” You don't need to remember Skill names.

## What changes when a project adopts Lumine

If the project already uses Lumine, open `AGENTS.md` and `docs/README.md` at the root. For first-time setup, install only `lumine-harness` globally. Ask the agent to inspect the project and list the files it would create, replace, keep and back up. It writes to the project after you approve the proposal.

```mermaid
flowchart TD
    A["Install lumine-harness globally"] --> B["Inspect the project and propose changes"]
    B -->|You approve| C["Create four Skills in .agents/skills/"]
    C --> D["lumine-plan"]
    C --> E["lumine-design"]
    C --> F["lumine-run"]
    C --> G["lumine-knowledge"]
```

**A Skill is a set of instructions for the agent.** The agent reads the Skills relevant to your request. You can move from discussing requirements to trying a design and back to editing the spec in one conversation.

| Project Skill | How it helps |
| --- | --- |
| `lumine-plan` | Investigate existing behavior, discuss related questions together, revise specs and acceptance criteria, and break work into tasks. |
| `lumine-design` | Compare interactions, build prototypes and add agreed behavior and preview links to the specs. |
| `lumine-run` | Diagnose, implement, test, arrange UI and code reviews, and record the results and your acceptance decisions. |
| `lumine-knowledge` | Check project knowledge against source code, trace the impact of changes and manage Lumine Reader. |

If you run local services, the agent can also create a project-specific `dev-servers` Skill to start and stop them. The agent uses the Runtime to run checks and start the reader. Where supported, hooks in the coding tool can remind the agent to read a rule or run a missing check. Look at the actual output to see what ran.

```text
project/
├── AGENTS.md               Scope, engineering rules and reading instructions
├── .agents/skills/         Project Skills
├── .lumine/
│   ├── cli                 Command-line entry point
│   ├── root.json           Project identity, version and runtime location
│   ├── project.json        Project settings and verification commands
│   ├── writing-guides/     Documentation and UI writing guidance
│   └── local/              Local state and private material
└── docs/
    ├── README.md           Project documentation index
    ├── references/         Shared drafts and references, when needed
    ├── repowiki/           Project knowledge
    │   ├── features/       Delivered features and business rules
    │   ├── architecture/   Modules, data flows and implementation
    │   ├── decisions/      Long-term choices and their rationale
    │   └── guides/         Development, operations and engineering standards
    └── plans/
        ├── README.md       Active plans
        ├── <plan>/
        │   ├── specs/      Desired behavior and acceptance criteria
        │   ├── design/     Prototypes and design files, when needed
        │   ├── tasks/      File changes, dependencies and progress
        │   └── validation/ Observed results, evidence and sign-off
        └── archive/        Archived plans
```

- **Edit documents directly.** You can change plans, project knowledge and acceptance records. Each directory's `README.md` sets the reading order. Ask the agent to reread the sections you edited. Preserve original drafts and note the source and access restrictions of shared material.
- **Maintain team rules together.** Follow the references in `AGENTS.md` when updating standards. Check `verify.commands` in `project.json` against the project's actual scripts when changing verification.
- **Review upgrades.** Lumine manages the four Skills, writing guides and runtime files. Existing projects need individual upgrades after a global update. Ask for the diff and backup list first. Preserve original files if edits conflict. If the upgrade stops partway through, check recovery records against the actual files before choosing how to recover. The `runtime` field in `.lumine/root.json` determines the runtime directory, which defaults to `.lumine/`. The `.lumine/local/` directory can contain private files. Don't share or clear it wholesale.

## Check progress and inspect changes in Lumine Reader

Ask the agent to “Start Lumine Reader” and open the local URL it returns. Or run `./.lumine/cli wiki reader start` at the project root.

| Question | Where to look |
| --- | --- |
| How does this work today? | Search **RepoWiki** for the feature. Follow the architecture diagram and source links to the implementation. If there's no article, ask the agent to trace the code and show its evidence. |
| What are we changing? | Select a plan in **Project Plans**. Open **Specs**, try the prototype in **Design Preview**, then check progress in **Tasks** and evidence in **Acceptance**. |
| Did the code change where I expected? | In **Change Lens**, check the comparison range, changed files and functions. Open related articles. Ask the agent to trace callers to find omissions. Changed fingerprints flag items to review. Matching fingerprints can't confirm that an explanation is accurate. |

Find reference material through `docs/README.md`. Tell the agent which file to read. References don't automatically appear in the reader or the conversation. When you're done, say “Stop Lumine Reader” or run `./.lumine/cli wiki reader stop`.

For a snapshot, say “Export an offline copy of Lumine Reader.” You can do this without starting the server. To use the terminal, choose a directory that **doesn't exist yet**.

```bash
./.lumine/cli wiki export --offline --out reader-offline
```

Copy the entire folder and double-click `index.html`. Export again after changes. Review the contents before sharing. By default, the export includes readable source files referenced by the docs. Add `--no-sources` to omit source files. The document text stays intact.

## When to write a plan

```mermaid
flowchart TD
    A["Describe the goal and check the facts"] --> B{"What do you need?"}
    B -->|Discussion or diagnosis| C["Findings and open questions"]
    B -->|Authorized local fix| D["Fix and test"]
    B -->|Feature or cross-module change| E["Revise specs and try designs as needed"]
    E --> F["Agree on rules and break down tasks"]
    F -->|You authorize work| G["Implement and test"]
    G --> H["Review, fix, retest and check the docs"]
    D --> H
    H --> I["Deliver for your acceptance"]
```

**A small fix can go straight to implementation.** Suppose the list goes blank because changing filters on page 8 still requests page 8. You could say “Go back to page 1 when the filters change. Keep ordinary pagination as it is.” The agent can fix this, test both paths, try the page and review the change. The delivery summary can hold the review results and any gaps without creating a plan.

**A small button can involve new business rules.** For an order export button, check the existing endpoint and decide who can export, whether to include the current page or all filtered results, and which fields to hide. “A user without permission cannot obtain the file by calling the endpoint directly” gives you a criterion to test alongside the button's visibility.

The next two projects are fictional. The file names and code paths illustrate where to look in your own project.

## Plan an offline travel journal from scratch

### Finish the thought before taking questions

> **You**  I want to record routes, take pictures and write entries on my phone, then edit them on my computer back home. I often have no signal. I'd like to write with friends and make an album automatically. I have more to add. Hold the questions and don't write files.
>
> **You**  Some photos show family. I don't want fellow travelers seeing them the moment I reconnect. That's it for now. Can you help me sort this out?
>
> **Agent**  Let's start with two decisions that affect the rest of the design.
>
> 1. If you write in the mountains and reopen the app the next day without a signal, what should you see? I'd keep text and photos on the phone so you can always read them. The photos will take up local storage.
> 2. What can leave the device automatically when you reconnect? I'd let you choose what to send first. That helps keep family photos private but adds a step each time you share.
>
> **You**  The text and photos must still be there. That's the only decision I'm making for now. Show me all the remaining questions together.
>
> **Agent**  We've agreed you can reopen the app offline and see the text and photos. Here's everything still open. Take these at your own pace.
>
> 1. Should anything upload automatically when you reconnect? What can sync to your own computer?
> 2. What can fellow travelers see? Are photos selected by default? If you write together, who can edit which pages?
> 3. If you edit across devices or with friends, what happens when two people edit the same page offline and reconnect?
> 4. Which places should the route include? If you share it, should it hide where you stay?
> 5. Which photos can an automatic album use? If you send it to friends, should the same sharing rules apply?
> 6. Which of these features do you need in the first release?

By default, the agent groups related questions. You can change the pace at any time, pick one topic and come back to the others.

> **You**  Let's start with sharing. One question at a time.
>
> **Agent**  Do your friends see a journal that keeps changing as you edit, or just the version you choose to send them?
>
> **You**  Just the version I choose. No automatic publishing. The first release only needs local entries and export. Leave joint editing, desktop sync, routes and automatic albums for later. Write this up as a plan. Use my draft in `docs/references/travel-notes.md` and keep the original intact.

### Turn a decision into something you can try

Open `docs/plans/travel-journal/specs/README.md` to find the two specs. You can do this before choosing a technology stack. If you only ask for specs, the new plan can start with just `specs/`. The agent can add `tasks/` when you ask for a breakdown.

| File | What to record at this point |
| --- | --- |
| `specs/local-entries.md` | AC-001 — Save text and two photos offline. Close and reopen the app. The text and both photos are still available. |
| `specs/sharing.md` | AC-002 — Reconnecting never shares an entry automatically. Editing the original after a manual export leaves the exported file unchanged. The default photo selection remains open. |

AC stands for acceptance criterion. Each ID is unique within a plan. Pick a photo you want to keep private. At what point does it get excluded? If you can't tell from the spec, try the interaction.

### Revise the spec after trying a prototype

> **You**  Build a clickable export preview. Use the same entry to compare selecting all photos by default with selecting none.
>
> **You**  I just tapped export and nearly shared the family photo. Start with no photos selected. Show the text and photo count before export. Let me export just the text. Update the spec and prototype.

For an early design, an offline HTML prototype in `design/` is enough. You can also use an [Open Artifacts](https://open-artifacts.ai/) project or, with permission, preview a page in the application itself.

In **Design Preview**, try exporting without photos, then with just the landscape photo. The counts should be 0 and 1. The agent records the agreed behavior and a link to `../design/export-preview.html` in `specs/sharing.md`, adding both cases to AC-002. AC-001 stays intact. The prototype shows the interaction. At delivery, open the actual file and check that it excludes the family photo.

### Ask for tasks without starting development

> **You**  I agree on the scope and criteria for the first release. Compare two ways of storing entries locally, especially the cost of large photos and recovery offline. Once I choose, break down the work. Just show me the tasks.

After you choose, the agent records the trade-off in the spec. Check the order in `tasks/README.md` and the files and tests in the individual task documents.

| Task document | What to check |
| --- | --- |
| `tasks/01-local-entries.md` | Create `src/entries/store.ts` and a test for reopening the app to cover AC-001. |
| `tasks/02-selective-export.md` | Read saved entries, add an export screen and create `src/export/render.ts`. Open the output and check its text, photo count and contents against AC-002. |

> **You**  Implement only the first task. Wait on the second until I've tried saving large photos.

The agent implements only the first task. Open `validation/README.md` to find the photo sizes, device and steps used to simulate losing signal and reopening the app. The second task stays on the list.

If you've reviewed the specs and any necessary designs, you can also authorize implementation directly. The agent fills in the tasks first and proceeds if no new risk emerges. It brings affected work back to you if it discovers a migration or remote write outside your authorization, or a decision that would change the scope.

## Add stock transfers to an existing inventory system

### Trace the current stock calculation first

> **You**  We need transfers between stores. The receiving store should see the shipment once it leaves, and the manager wants to sell the items right away. Check how orders, inventory and store permissions work together. Don't edit code.

Suppose the agent finds that placing an order reduces the store's sellable quantity in `src/orders/reserve.ts`. The purchasing flow in `src/stock/receive.ts` only accepts a whole shipment. Reusing it raises two questions.

> **Agent**  Store A ships ten units. Store B receives eight. How many can B sell, and who handles the remaining two?
>
> **You**  I've changed my mind. Show items in transit after shipment. Make them sellable only on receipt. Allow partial receipts and keep the rest in transit. Only authorized staff at B can confirm receipt. Draft a plan.

### Follow one change across the plan

You review partial receipts (AC-001) and store permissions (AC-002) in `docs/plans/stock-transfers/specs/`, try the receiving screen and ask for tasks. Before development starts, you edit `specs/receiving.md` by hand to add “If the connection drops and staff retry the same receipt, credit the stock only once.”

> **You**  Reread my edit. Update the affected specs, prototype and tasks. Don't start implementation. Keep the old test results for full shipments.

```mermaid
flowchart TD
    A["Count each receipt once"] --> B["API tells retries and new batches apart"]
    A --> C["UI distinguishes unknown from failed"]
    B --> D["Update affected criteria and tasks"]
    C --> D
    D --> E["Retest this version and keep old evidence"]
```

| Where to look | What should change |
| --- | --- |
| `specs/receiving.md` | AC-003 — The response is lost after eight units arrive. Retrying the same receipt still adds only eight units to B's sellable stock. Two remain in transit. |
| `specs/inventory-and-access.md` | Give each receipt an operation ID. Reuse it for retries and issue a new one for the next batch. Check store permissions on the server every time. |
| `design/receiving.html` | After a timeout, show “Receipt status unknown” and offer to check the result. Confirm the outcome before receiving the remaining two units. |
| `tasks/01-record-receipt.md` | Check old data and migration risks first. Commit or roll back the receipt and inventory change together. Test concurrent retries, unauthorized access and partial receipts. |
| `tasks/02-store-ui.md` | Connect the status check, simulate a lost response and reopen the page to check sellable and in-transit quantities. |

> **You**  Two separate receipts of five each should both count. Add that to AC-003 so we don't use matching quantities to detect retries. Leave the existing purchasing flow intact.

Two separate receipts should add ten units. Retrying one receipt of five should add just five. Ask the agent to compare these cases. The previous full-shipment results apply only to the version tested. Review the latest specs, interactions, migration strategy and tasks, then authorize the work you want.

> **You**  Implement transfers as agreed. Test the migration and rollback in the test database. Leave production data untouched.

## Review the evidence and accept the delivery

Once authorized, the agent implements, tests and fixes issues within scope. For a UI change, it checks interactions and feedback on the actual page, fixes defects and retests before reviewing the code. Other changes can go straight to code review. A code fix that affects the UI calls for another check of the affected screen and a review of the new diff.

Both reviews favor a read-only reviewer who didn't implement the change. An active review stays with its reviewer, with no fixed time limit. If delegation is unavailable, the implementer reviews the work and discloses the limitation. If runtime conditions can't be restored, code review can proceed with missing checks marked `unverified` until they can run. Generic `check taste` findings are clues. Mandatory project checks still apply.

**UI and code share one final human acceptance decision.** You can accept a design the agent questions or reject one it recommends. Open `validation/README.md` and check four kinds of evidence for each criterion.

| For stock transfers | How to assess it |
| --- | --- |
| Automated checks | Which tests did `./.lumine/cli verify` actually run? Did they include two receipts of five, a retry and an unauthorized request? |
| Runtime or device | Simulate losing the response, retry and refresh. Check stock, units in transit and receipt history. A success message alone tells you very little. |
| Knowledge updates | Compare the stock calculation, API and user guidance with the current implementation. Can the next person find the rules? |
| Human acceptance | Decide from your own review. Passing tests, authorizing work or approving a prototype cannot stand in for your sign-off. |

You can edit the acceptance table or sign off in chat, all at once or one item at a time. To sign off by hand, enter `approved` in the **Human** column. In the **Evidence** cell on the same row, write “approved by user” and what you accepted. For example, “approved by user, stock and in-transit counts correct after partial receipts.”

> **You**  I've tested partial receipts. I accept that part. I haven't tried retries after a connection loss yet.
>
> **You**  The numbers are right after a retry, but the screen keeps saying the receipt status is unknown. I reject that item. Just record this for now.

The agent rereads the latest record, enters `approved` for partial receipts and `failed` for retries, cites your decisions and leaves the rest alone. A request to record a decision doesn't authorize a code change. If you withdraw a decision or the deliverable changes materially, the affected items return to `pending`. The earlier conclusion and its scope stay on record. Results of automated and runtime checks remain factual.

> **You**  Go ahead and fix the message. Retest after a connection loss and I'll try it again.
>
> **You**  I can see the result in this version. I accept retries. I also verified and accept the store permissions.

Once you've accepted the full delivery with no unresolved dispute, there's no need to sign again. The agent updates lasting project knowledge in RepoWiki, archives the plan and updates the indexes. Look in RepoWiki for current behavior and the archived plan for the tests run on a specific version.

## Quick reference

| Goal | What you can say |
| --- | --- |
| Use existing material | Compare the attached `minutes.md` with `docs/references/draft.md`. List conflicts and preserve both originals. |
| Change the pace | Pause the questions. Separate decisions, options, rejected ideas and unanswered questions. |
| Revise the scope | Update only the rule we just agreed on. Which tasks and tests need to change? |
| Resume in a new session | Read the current specs, manual edits, tasks and verification records. Compare them with recent code changes. Tell me where we left off and continue only the authorized work. |
| Check a delivery | Show me what passed, failed or still needs testing for this version. Include steps to reproduce the results. |
| Check versions | Run `./.lumine/cli version` and compare the project version with the global version detected on this machine. |

If the previous discussion stayed in chat, bring the key points or draft into the new session. The new agent may have no access to past messages.

### Where is the plan?

| Stage | Value | Meaning |
| --- | --- | --- |
| Draft | `draft` | The idea is still taking shape. This is the fallback when `specs/README.md` omits `status`. |
| Spec review | `spec-review` | Check scope, rules and acceptance criteria. The `plan new` template sets this stage by default. |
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
