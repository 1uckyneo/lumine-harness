# Sharing Open Artifacts designs

See the [Open Artifacts website](https://open-artifacts.ai/) for product documentation. Teammates can implement an approved design from the spec and shared files even without the tool.

## Files to share

- Check where the tool saved the project. You can share it under `docs/plans/<plan-name>/design/open-artifacts/<name>/`. Existing `design/<dir>/` folders and `design.openArtifactDir` in `.lumine/project.json` remain supported. When screens share a design system, identify the version they use and check whether they reflect the latest changes.
- Share design sources and exports the team needs. Ignore `**/.artifact.json`, `**/_agent/` and private registration, sharing and server state in `.gitignore`.
- Record agreed interactions, states and relative links to shared files in `docs/plans/<plan-name>/specs/<module-spec>.md`. Screenshots can help compare appearances. To let teammates try interactions in Lumine Reader, put a standalone `.html` file in `design/` outside the project’s Open Artifacts folder. Test it as an offline HTML prototype following `lumine-design`. If you only have source files or screenshots, describe what users can inspect without promising a working demo.

## Continue in the available environment

For creation, handoff, editing, validation and export, follow the installed Open Artifacts `SKILL.md` and current tool `instructions`. Avoid duplicating third-party protocols or version-specific JSON schemas in Lumine.

Without the tool, read `specs/<module-spec>.md` and inspect available text, markup, styles and exports in `design/open-artifacts/<name>/`. Implement the approved spec without assuming filenames or formats or requiring installation.

If the user explicitly requests creation or live editing and the tool is missing, preserve existing files and explain what you can read. Check current plugin or standalone Skill support for that host on the official site. Never install automatically or record personal tool availability in team configuration or RepoWiki.
