# Project Documentation Index

- [Project RepoWiki](<{{wiki_docs_entry}}>) covers shipped features, architecture, long-term decisions, and development and operations guides. Use Lumine Reader to explore diagrams, interactive canvases, and linked source code.
- [Plans and tasks](./plans/README.md) lists current plans. Review specifications, designs, and tasks there and track implementation and acceptance.

## Essential Reader & Verification Commands

```bash
./.lumine/cli wiki reader start    # Start Lumine Reader (also supports status | restart | stop)
./.lumine/cli wiki lens            # Inspect which symbols and RepoWiki pages are impacted by recent edits
./.lumine/cli plan list            # List active plan packages
./.lumine/cli verify               # Run project health, RepoWiki integrity, plan checks, UI taste, and configured verification commands
```
