# Lumine Collaboration Guide

Lumine Harness helps you build and maintain software with a coding agent. Talk to the agent in your usual coding tool. Explore ideas in chat, then ask the agent to save the decisions, designs, tasks and verification results in the project. You can edit the files directly or use Lumine Reader to track progress, try prototypes and review the work.

## Start with the work you want to do

For a new project, start in an empty directory. For an existing project, open the repository root. If the front end and back end live in separate repositories, open their common parent directory. If you're unsure where to start, ask the agent to take a look.

> Does this project already use Lumine? If so, tell me which version it uses, where to find the docs and what work is in progress. If it doesn't, tell me what I'd need to get started. Don't change any files yet.

Pick the job you want to do and say how far the agent can go this time. Each row below is a separate starting point.

| Starting point | What you can say |
| --- | --- |
| A new product | I want a travel journal that works in the mountains without a signal. I have a few more ideas. Let me finish before we sort them out. Don't create files yet. |
| An unfamiliar project | Walk me through the stack, the main modules and how to run the project. Which files should I read first to see how it fits together? |
| Checking the stack | Which UI libraries do we use? Show me a real page for each and where to change the theme. List dependencies with no confirmed usage separately. |
| Planning a move | Would a database backup alone recover uploads and inline images on a new server? Check the code and deployment files, flag what needs checking on site and leave the deployment alone. |
| An existing feature | Trace what happens when I click Save. Show me the code that checks permissions and writes the data. |
| A new feature | Add an export button to the order list. Check which endpoints and components we can reuse and show me a proposal first. |
| A complex change | I want to manage purchases, transfers and returns together. Let me finish, then help me identify shared inventory rules and open questions. |
| A whole website | Use Open Artifacts to create a design system. Show me the home page and a detail page together so I can judge how well they fit. |
| A specific screen | Use our existing components to make two clickable filter panels. I want to try clearing and reapplying filters on my phone. |
| A bug | The list sometimes goes blank when I change filters. Reproduce it and check the request parameters and the server query. Just diagnose it for now. |
| A refactor | The save function keeps growing. Find its callers, suggest two ways to split it up and explain how we'd check that the behavior stays the same. |
| Slow performance | Measure the first page load. Break down time spent on requests and rendering so we have a baseline before changing anything. |
| A review | Review these changes for access control, repeated submissions and compatibility with existing data. Give me steps to reproduce any issues. Don't edit the code. |
| Verification and acceptance | Give me a working build and steps to check each criterion for this version. Tell me what you couldn't test. |
| Resuming work | Compare the last plan with the latest code. Tell me where we left off before you write any more code. |
| Updating project knowledge | Check the login instructions against the code. Update the parts you've verified in RepoWiki. |

For a question or diagnosis, the agent stops after reporting what it found. When you're ready, follow up with “Fix the cause we just identified and add a regression test. Keep everything else working as it does today.” You don't need to remember Skill names.

## What changes when a project adopts Lumine

**If the project already uses Lumine**, start with `AGENTS.md` and `docs/README.md` at the root. The first tells the agent which project rules apply. The second helps you find the docs.

**For first-time setup**, follow the [installation instructions](https://github.com/1uckyneo/lumine-harness/blob/main/README.md#getting-started) or the [Gitee mirror](https://gitee.com/thrulife2gether/lumine-harness/blob/main/README.md). Install only `lumine-harness` globally. It handles setup and upgrades. Ask the agent to inspect the project and list the files it would create, replace, keep and back up. It writes to the project after you approve the proposal.

```mermaid
flowchart TD
    A["Install lumine-harness globally"] --> B["Inspect the project and propose changes"]
    B -->|You approve| C["Create four Skills in .agents/skills/"]
    C --> D["lumine-plan"]
    C --> E["lumine-design"]
    C --> F["lumine-run"]
    C --> G["lumine-knowledge"]
```

**A Skill is a set of instructions for the agent.** The four Skills come with the project. You don't need to install them separately. You can discuss requirements, design a screen and return to the spec with the same agent. It reads the Skills that apply to your request.

| Project Skill | How it helps |
| --- | --- |
| `lumine-plan` | Investigate existing behavior, discuss related questions together, revise specs and acceptance criteria, and break work into tasks. |
| `lumine-design` | Work with you on site-wide styles, components and screens, build prototypes and add agreed behavior and design links to the specs. |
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
    │   ├── features/       Current features and business rules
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

**Just cloned a project?** Adoption and upgrades from v4.5.0 include the reader, scripts and offline fonts in `.lumine/wiki-reader/`. Commit that directory with the project. To read, use stable Node.js 22.18.0 or later. No global Skill, host hook, application dependencies or online installation are required. On Windows run `node .lumine/wiki.mjs reader start` from the project root. Substitute `reader status`, `reader restart`, `reader stop`, `serve` or `export --offline --out "new folder"` for `reader start` as needed. If `.lumine/root.json` specifies a custom `runtime` path, use `wiki.mjs` in that directory. Full project checks still require the project's toolchain.

For `READER_LISTEN_DENIED`, ask the agent to request permission to listen on `127.0.0.1` through its host, or retry the same command in an authorized local terminal. For `READER_PORT_CONFLICT`, append `--port 0` to let the system choose a free port.

If files are missing or mismatched, compare the checkout with the current commit and preserve local edits. Ask the maintainer to commit missing files or upgrade older projects that use external assets. You can read `docs/repowiki/` directly in the meantime. Starting the reader never installs a global Skill or edits personal settings. If the agent flags a missing host adapter, the maintainer can add it while keeping existing selections. Reading still works.

| Question | Where to look |
| --- | --- |
| How does this work today? | Search **RepoWiki** for the feature. Follow the architecture diagram and source links to the implementation. If there's no article, ask the agent to trace the code and show its evidence. |
| What are we changing? | Select a plan in **Project Plans**. Read **Specs**, find designs or try an HTML prototype in **Design Preview**, then check progress in **Tasks** and evidence in **Acceptance**. A new plan may have only specs. |
| Did the code change where I expected? | **Change Lens** starts with **Uncommitted changes**. If you just committed, select **Last Git commit**. Inspect the files, functions and related articles. Ask the agent to check the explanations against the code. Fingerprints only tell you whether tracked content has changed. |

When taking over a project, look for “Explore the tech stack” on the RepoWiki home page. If it’s absent, check the overview or reading order, or ask the agent to trace a feature to its code. “Knowledge maintenance” at the bottom counts explicit topic declarations and shows possible matches separately. Check the plan’s validation records for acceptance.

**Still seeing an old version?** The running reader uses files from the directory where it started. Ask the agent to check the project directory, the current Git branch if applicable and the project version shown by `./.lumine/cli version`. Refresh the page after doc edits. After a runtime or reader upgrade, ask the agent to restart Lumine Reader and open the URL it returns. Offline copies show only what was there at export time.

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
> **You**  Just the version I choose. No automatic publishing. The first release only needs local entries and export. Leave joint editing, desktop sync, routes and automatic albums for later. Use my draft in `docs/references/travel-notes.md` to write a plan. Keep the original intact and write only the specs for now.
>
> **Agent**  I've listed the scope of the first release and the ideas we're saving for later in `docs/plans/travel-journal/specs/README.md`. Both specs are open for revision. One question still matters for this release. Should photos be selected by default when you export?

### Turn a decision into something you can try

**A spec describes what someone can do and how to check that it works.** Open these files from the plan's spec index. You can do this before choosing a technology stack. If you only ask for specs, the new plan can start with just `specs/`. The agent can add `tasks/` when you ask for a breakdown.

| File | What to record at this point |
| --- | --- |
| `specs/local-entries.md` | AC-001 — Save text and two photos offline. Close and reopen the app. The text and both photos are still available. |
| `specs/sharing.md` | AC-002 — Reconnecting never shares an entry automatically. Editing the original after a manual export leaves the exported file unchanged. The default photo selection remains open. |

AC stands for acceptance criterion. Each ID is unique within a plan. Pick a photo you want to keep private. At what point does it get excluded? If you can't tell from the spec, try the interaction.

### From a site-wide design to a working export preview

Keep working with the agent that wrote the specs. You can focus on a single screen or explore the look of a whole site, several pages and individual interactions together. Suppose you choose [Open Artifacts](https://open-artifacts.ai/) for this project.

> **You**  I'd like to see the journal as a website. Use Open Artifacts to make a design system with type, colors, photo cards and buttons. Use it for the entry list, the journal entry and the export page. Leave the app code alone for now.
>
> **Agent**  I've listed the design system and all three pages in `design/README.md`. You can view them together in Open Artifacts. The export page uses the same photo cards as the entry. Can you tell which photos will go into the file?
>
> **You**  I can't. Put a check mark on selected photos. Make a clickable prototype with the same entry so I can compare starting with all photos selected and starting with none.
>
> **Agent**  In Lumine Reader, go to **Project Plans → Travel Journal → Design Preview** and choose `export-preview.html`. Both versions use a family photo and a landscape. Try exporting just the text, then include the landscape.
>
> **You**  The preview with everything selected included the family photo. I don't want it in the exported file. Start with none selected. Show the text and photo count before export. Let me export just the text. Update the spec and design.
>
> **Agent**  I've updated the export page and the prototype. In `specs/sharing.md`, AC-002 now covers both cases, with expected counts of 0 and 1, and links to `../design/export-preview.html`. AC-001 for local entries is unchanged.
>
> **You**  Make the Cancel button a little lighter on the export page. Leave the other pages alone.
>
> **Agent**  I lightened just that button's background on the export page and in the prototype, then checked that the label was still legible. The button works the same way, so I kept the spec and acceptance criteria as they were.

**Where you look depends on what you want to try.** Use any of these approaches on its own or combine them.

| Goal | Where to look |
| --- | --- |
| Refine a design system, components or web pages | Edit the project in Open Artifacts. Shared design projects can go under `design/open-artifacts/` in the plan. The running reader shows the project directory and readable files. |
| Compare interactions quickly | Ask the agent to build a standalone HTML prototype or export one from a design tool into `design/`. Try it in **Design Preview** without installing a design tool. |
| Try a page in an existing app | With your permission, the agent can build the screen in place using existing components and sample data, then register the preview URL and component. Start the app and open the page or inspect the component source from **Design Preview**. |

The prototype shows how the controls work. At delivery, open the file the software actually exports and check that it excludes the family photo.

### Choose the technology and get a build you can try on your phone

> **You**  I agree on the scope and criteria for the first release. I'd like to try it on my phone. Would you start with a website or a mobile app? Where would the photos go, and could I reopen it offline? Just give me your recommendation for now.
>
> **Agent**  You can try a mobile site by opening a link. We could store text and photos in the browser's IndexedDB and cache the pages so they open offline. Clearing site data would erase local entries. A native app could keep photos in its own directory, but we'd have to build and install it first. We'd need to test storage with large photos either way. I'd start with a mobile site so you can try the interactions sooner.
>
> **You**  Let's build the mobile site in TypeScript. Record the trade-offs and show me a task breakdown. Don't start coding yet.

The agent records the choice and its limitations in the spec. Check the order in `tasks/README.md` and the files and tests in the individual task documents.

| Task document | What to check |
| --- | --- |
| `tasks/01-local-entries.md` | Build the entry screen, cache the files needed offline and use `src/entries/store.ts` to save and load entries. Test reopening offline against AC-001. |
| `tasks/02-selective-export.md` | Read saved entries, add an export screen and create `src/export/render.ts`. Open the output and check its text, photo count and contents against AC-002. |

> **You**  Implement only the first task. Use our test environment to give me a build I can open on my phone. Wait on the second task until I've tried saving large photos.
>
> **Agent**  You can now save and reopen entries. Export is still on hold. I've put the test link and steps in `validation/README.md`. Open the link on your phone while connected. Once it says it's ready for offline use, turn on airplane mode, write a few words and save two large photos. Close the page and reopen the same URL. Check the text and photos. I've simulated a lost connection in a desktop browser. I haven't tested on a phone yet.

After trying it, tell the agent your phone model, the photo sizes, how long you waited and what you saw on reopening. It can add your observations to the record. A note in `tasks/README.md` explains that the second task awaits your decision after the large-photo test.

If you've reviewed the specs and any necessary designs, you can also authorize implementation directly. The agent fills in the tasks first and proceeds if no new risk emerges. It brings affected work back to you if it discovers a migration or remote write outside your authorization, or a decision that would change the scope.

### Pick up the work in a new session

When changing tools, handing off to a teammate or starting a new chat, open the same project and make sure the next person or agent can read the latest files. Bring notes or a draft for decisions that stayed in chat. Teammates pulling from the repository won't see changes that exist only on your machine.

> **You**  Let's pick up the travel journal. Reread the specs, designs, tasks and verification records in `docs/plans/travel-journal/`, including my edits. Compare them with the code. Tell me what works and which decisions are still open. Don't change anything yet.
>
> **Agent**  The code handles saving locally and reopening offline. I found only desktop test results. There's an export prototype, but implementation hasn't started. You wanted to try large photos first. How did that go on the phone?
>
> **You**  I saved two 8 MB photos offline on my phone and reopened the site. Both were there along with the text. I accept the first task. Go ahead with the second one using the latest sharing spec.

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

Back in the stock transfer example, you should be able to try the feature yourself by following the agent's instructions.

> **Agent**  In the test environment, sign in as receiving staff at Store B. Open **Transfers in transit** and find a shipment of ten units with none received. Note B's sellable quantity, receive eight units and refresh. The sellable quantity should increase by eight, with two still in transit. See `validation/README.md` for the retry and access control tests, their results and the migration and rollback records.

**You review the UI and code together at final acceptance.** You can accept a design the agent questions or reject one it recommends. Select the plan in **Project Plans** and open **Acceptance**. Check four kinds of evidence for each criterion. If a project verification report appears at the top, check which tests ran and then look at the evidence for each scenario.

| For stock transfers | How to assess it |
| --- | --- |
| Automated checks | Which tests did `./.lumine/cli verify` actually run? Did they include two receipts of five, a retry and an unauthorized request? |
| Runtime or device | Simulate losing the response, retry and refresh. Check stock, units in transit and receipt history. A success message alone tells you very little. |
| Knowledge updates | Compare the stock calculation, API and user guidance with the current implementation. Can the next person find the rules? |
| Human acceptance | Decide from your own review. Passing tests, authorizing work or approving a prototype cannot stand in for your sign-off. |

The table in the reader is read-only. You can sign off in chat, all at once or one item at a time. To record a decision yourself, open the plan's `validation/README.md` in an editor. Enter `approved` in the **Human** column for the item you accept. In the **Evidence** cell on the same row, write “approved by user” and what you accepted. For example, “approved by user, stock and in-transit counts correct after partial receipts.”

> **You**  I've tested partial receipts. I accept that part. I haven't tried retries after a connection loss yet.
>
> **Agent**  I've recorded your approval for partial receipts (AC-001). Store permissions (AC-002) and retries (AC-003) are still awaiting your decision.
>
> **You**  The numbers are right after a retry, but the screen keeps saying the receipt status is unknown. I reject that item. Just record this for now.

The agent rereads the latest record, marks only the human decision for AC-003 as `failed` and records what you saw. A request to record a decision doesn't authorize a code change. If you withdraw a decision or the deliverable changes materially, the affected items return to `pending`. The earlier conclusion and its scope stay on record. Results of automated and runtime checks remain factual.

> **You**  Go ahead and fix the message. Retest after a connection loss and I'll try it again.
>
> **Agent**  I've fixed and retested it. Checking the result now shows the quantity received. I've added the new evidence. AC-003 is ready for you to retry. Your decision on partial receipts still stands.
>
> **You**  I can see the result in this version. I accept retries. I also verified and accept the store permissions.

Once you've accepted the full delivery with no unresolved dispute, there's no need to sign again. The agent checks for lasting conclusions still missing from RepoWiki, updates it as needed, then archives the plan and maintains the indexes. The archive command moves the plan and updates its status. Check RepoWiki separately for completeness. Look in RepoWiki for current behavior and the archived plan for the tests run on a specific version.

## Quick reference

| Goal | What you can say |
| --- | --- |
| Use existing material | Compare the attached `minutes.md` with `docs/references/draft.md`. List conflicts and preserve both originals. |
| Change the pace | Pause the questions. Separate decisions, options, rejected ideas and unanswered questions. |
| Revise the scope | Update only the rule we just agreed on. Which tasks and tests need to change? |
| Check a delivery | Show me what passed, failed or still needs testing for this version. Include steps to reproduce the results. |
| Check versions | Run `./.lumine/cli version` and compare the project version with the global version detected on this machine. |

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
