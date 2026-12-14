# Changelog

## Unreleased

- Move the repository identity and public installation links to `1uckyneo/lumine-harness`.
- Document the host-neutral canonical Skill, generated Codex Plugin wrapper, repository Marketplace catalog, and eight Agent Adapter boundaries.
- Rename the reusable package to `lumine-harness` and all generated project phase Skills to `lumine-harness-*`.
- Make `skills/lumine-harness` the single canonical source; the Codex Plugin wrapper is generated and checked for drift.
- Add explicit ZCode and DeepSeek Harness Adapter contracts alongside Codex, Qoder, Trae, Kimi Code, Cursor, and OpenCode.
- Keep `.agents/skills` and root `AGENTS.md` as the only shared Skill and instruction sources.

## 3.7.0 - 2026-12-14

- Ask the agent to export Lumine Reader or RepoWiki Reader for offline use, or download a ZIP from the live reader. Keep the extracted folder intact and double-click `index.html` to browse and search without a server.
- Use `wiki export --offline --out <new-dir>` to save the same snapshot directly. Existing `wiki export --out <dir>` output remains suitable for static HTTP hosting.

## 0.1.0 - 2026-06-01

- Initial public package for `lumine-harness`.
- Includes the canonical Agent Skill package, Codex plugin wrapper, and repo marketplace metadata.
- Supports harness adoption across workspace, full-stack, backend-only, frontend-only, and traditional project topologies.
