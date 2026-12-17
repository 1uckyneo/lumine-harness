# Documentation after adoption or upgrade

After installation, review the project’s documentation, navigation and actual behavior. On upgrade, limit changes to affected material and identified gaps.

## Provide the shared collaboration guide

1. On adoption or upgrade, the agent reads `references/en/collaboration-guide.md` from the installed `lumine-harness` package. Its Chinese counterpart is `references/collaboration-guide.md`. Upstream maintains one original per language. Avoid extra copies in the four daily Skills.
2. Merge the matching language into the Lumine collaboration guide under `docs/repowiki/guides/`. Add or preserve project frontmatter, the stable `id`, filename, relative links and navigation position. Keep the continuous example, everyday quick reference and explanations of all seven plan stages and six validation statuses. If the shared text has no project source links, include verified project-relative paths under `sources` in the frontmatter, for example `- path: .agents/skills/lumine-plan/SKILL.md`. Use the actual installation path, give each source an ID and title, and link it to the applicable heading in `sections`. A `watch` scope alone does not identify a source.
3. Compare existing content section by section and preserve manual edits. Move project-specific business rules, engineering standards and service instructions to the relevant project pages, preserving their authority and references. Keep unresolved passages intact and report conflicts. Avoid replacing the entire page. If the original is unavailable, report what remains unsynced.
4. Open the guide from the RepoWiki overview. Check that a new team member can follow the example without prior knowledge of the project or its stack. Keep project instructions accessible under the relevant topics. Review links, navigation and affected Wiki fingerprints.

## Check project material

- Keep scope, safety boundaries, authorized standards, daily Skills and optional service routes in root `AGENTS.md`. Aim for 120 lines or fewer, with a soft limit of 150 for complex multi-repo projects. Place detailed standards and architecture in `docs/repowiki/`.
- Review applicable modules across the nine documentation topics. Explain behavior, exceptions, limits and checks. Link verified code with `source://path#symbol`. Identify gaps when no implementation exists. Page counts and word counts cannot establish coverage. Avoid internal classification terms in user-facing pages.
- Check `inspect` hints against real startup scripts. If the project needs local services, follow the user’s choice and `references/en/dev-servers-recipe.md` in the installed package. Skip this for projects without services.
- Check the RepoWiki and plan links in `docs/README.md`. If `docs/references/` exists, document sources, uses and access limits in its `README.md`. References do not enter the reader or agent context automatically and do not establish implementation or acceptance.
- On upgrade, Lumine ignores `index.md` as an entry point. Preserve unique material, site homepages and manual edits. Reconcile old rules and references. Fix active links and affected Wiki watch paths before refreshing fingerprints.

## Report evidence by layer

1. Run `./.lumine/cli verify` and review distributed files, root resolution, configuration, recovery records, `.gitignore` and selected host settings.
2. Check navigation, naming, page scope and diagrams in **Lumine Reader** (`RepoWiki | Project Plans | Change Lens`). Review affected pages for `DOC_NAME_AWKWARD`, `DOC_TOO_BROAD` and `DIAGRAM_DENSE_UNLAYERED` warnings.
3. Confirm a new session can find the right standards and Skills from `AGENTS.md`. Exercise reader search, offline Mermaid diagrams and source drawers. For generated `dev-servers`, test starting and stopping individual services and all services, and check port conflicts. Report only observed host Hook behavior and mark missing live evidence as unverified.
4. Leave human acceptance to the user. Users may sign off in Markdown or chat, together or item by item. Follow `lumine-run` to record only their explicit decisions.
