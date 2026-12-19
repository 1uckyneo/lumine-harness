# Documentation after adoption or upgrade

At adoption, use the overview and reading order to locate the stack, runtime constraints and data stores. Trace a real operation to its source, permissions and recovery steps where applicable. On upgrade, review affected content and known gaps. Preserve custom navigation and actual business states. See [authoring guidance](authoring-and-diagrams.md).

After installation, review the project’s documentation, navigation and actual behavior. On upgrade, limit changes to affected material and identified gaps.

## Provide the shared collaboration guide

1. On adoption or upgrade, the agent reads `references/en/collaboration-guide.md` from the installed `lumine-harness` package. Its Chinese counterpart is `references/collaboration-guide.md`. Upstream maintains one original per language. Check the Wiki guide separately after updating managed Skills. Keep the tutorial out of daily Skills and routine required reading.
2. Merge the matching language into the Lumine collaboration guide under `docs/repowiki/guides/`. Add or preserve project frontmatter, the stable `id`, filename, relative links and navigation position. Retain the examples of planning a new product and changing an existing system, the everyday quick reference and explanations of all seven plan stages and six validation statuses. If the shared text has no project source links, include verified project-relative paths under `sources` in the frontmatter, for example `- path: .agents/skills/lumine-plan/SKILL.md`. Use the actual installation path, give each source an ID and title, and link it to the applicable heading in `sections`. A `watch` scope alone does not identify a source.
3. Compare sections and preserve applicable manual edits. Keep new project-specific examples, sections and tutorials out of the guide and navigation. Retain existing project rules, engineering standards and service instructions in their own topics. Check their authority and references. If the original is unavailable or a safe merge is impossible, keep the affected text and report the differences. Avoid replacing the entire page.
4. Open the guide from project navigation and the RepoWiki overview. Compare the body with the matching original. Check the summary, indexes, links, diagrams and section mappings to sources. A new reader should be able to identify the four Skills, revise specs and resume work without knowing the stack. Review affected Wiki fingerprints and report distribution and guide integration separately.

## Check project material

- Keep scope, safety boundaries, authorized standards, daily Skills and optional service routes in root `AGENTS.md`. Aim for 120 lines or fewer, with a soft limit of 150 for complex multi-repo projects. Place detailed standards and architecture in `docs/repowiki/`.
- Review applicable modules across the nine documentation topics. Explain behavior, exceptions, limits and checks. Link verified code with `source://path#symbol`. Identify gaps when no implementation exists. Page counts and word counts cannot establish coverage. Avoid internal classification terms in user-facing pages.
- Check `inspect` hints against real startup scripts. If the project needs local services, follow the user’s choice and `references/en/dev-servers-recipe.md` in the installed package. Skip this for projects without services.
- Check the RepoWiki and plan links in `docs/README.md`. If `docs/references/` exists, document sources, uses and access limits in its `README.md`. References do not enter the reader or agent context automatically and do not establish implementation or acceptance.
- On upgrade, Lumine ignores `index.md` as an entry point. Preserve unique material, site homepages and manual edits. Reconcile old rules and references. Fix active links and affected Wiki watch paths before refreshing fingerprints.

## Report evidence by layer

1. Run `./.lumine/cli verify` and review distributed files, root resolution, configuration, recovery records, `.gitignore` and selected host settings.
2. In **Lumine Reader** (`RepoWiki | Project Plans | Change Lens`), follow the navigation to an article. Check for confusingly similar entries and trace branches, exceptions and failures against source. Use `DOC_NAME_AWKWARD`, `DOC_TOO_BROAD` and `DIAGRAM_DENSE_UNLAYERED` as prompts for review.
3. Confirm a new session can find the right standards and Skills from `AGENTS.md`. Exercise reader search, offline Mermaid diagrams and source drawers. For generated `dev-servers`, test starting and stopping individual services and all services, and check port conflicts. Report only observed host Hook behavior and mark missing live evidence as unverified.
4. Leave human acceptance to the user. Users may sign off in Markdown or chat, together or item by item. Follow `lumine-run` to record only their explicit decisions.
