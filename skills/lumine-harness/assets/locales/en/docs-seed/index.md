# Project Documentation Index

This project keeps two focused documentation directories backed by **Lumine Reader** (`./.lumine/cli wiki reader start`):

- **[Project RepoWiki](<{{wiki_docs_entry}}>)** (`docs/repowiki/`): 100% pure-Markdown long-lived project truth covering system overview, delivered features (`features/`), architecture (`architecture/`), technical decisions (`decisions/`), and operations guides (`guides/`)—complete with inline `source://path#symbol` jumps, offline Mermaid diagrams, `yaml lumine` views, and open-by-default `html lumine` canvases.
- **Plans & Tasks (`docs/plans/`)**: pre-coding human review and execution tracking space (small scoped fixes and Q&A skip `docs/plans/`).
  - `docs/plans/<plan-name>/`: unified 4-folder plan package (`specs/`, optional `design/` offline multi-board HTML prototypes or Open Artifacts project folders, phased `tasks/` blueprints, and `validation/` layered acceptance records plus screenshots/evidence).
  - `docs/plans/archive/`: completed packages archived after promoting lasting product capabilities into `docs/repowiki/features/`.

## Essential Reader & Verification Commands

```bash
./.lumine/cli wiki reader start    # Start Lumine Reader (also supports status | restart | stop)
./.lumine/cli wiki lens            # Inspect which symbols and RepoWiki pages are impacted by recent edits
./.lumine/cli plan list            # List active plan packages
./.lumine/cli verify               # Run project health, RepoWiki integrity, plan checks, UI taste, and configured verification commands
```
