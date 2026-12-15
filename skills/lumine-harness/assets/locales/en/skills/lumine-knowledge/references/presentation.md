# Choosing Markdown blocks for Lumine Reader

Keep the main conclusion in the Markdown text so people can read it outside **Lumine Reader**. On the opening line of a code fence, write the language first. Add a space and the word `lumine` to request a view or canvas.

| Reader's goal | Fence label | What Lumine Reader does |
| --- | --- | --- |
| Read or copy an example | `yaml` or `html` | Shows source code without interpreting YAML as a view or running HTML scripts |
| Use a built-in component | `yaml lumine` | Renders the component named by the YAML `type` field |
| Try a custom interaction | `html lumine` | Runs the supplied HTML, CSS, and JavaScript in an isolated canvas |

Existing `lumine-view` and `lumine-html` blocks still work as aliases for `yaml lumine` and `html lumine`, respectively. Use the new labels when writing new content. Existing pages need no bulk conversion.

## 1. Structured `yaml lumine` Fences

Every `yaml lumine` block needs `version: 1`, `type`, and a stable `id`. Start the ID with an ASCII letter, followed by letters, digits, dots, underscores, or hyphens. Add `title` as needed for the selected component.

````markdown
```yaml lumine
version: 1
type: term
id: change-lens
term: Change Lens
meaning: Maps changes in source code to the RepoWiki pages that reference it.
```
````

- **`steps`**: Ordered walkthrough linked to a preceding Mermaid diagram via `diagram: <id>` and per-step `nodes: [...]`. Placing a Mermaid fence immediately before its `steps` block forms a diagram walkthrough: both stay in normal document flow (no sticky diagram covering prose), and "Locate this step in the diagram" opens the zoom dialog with that step's nodes highlighted, its text below, and previous/next navigation; closing returns to the reading position.
- **`comparison`** compares up to 6 options across 30 rows.
- **`codemap`**: Layered map from architecture roles directly to `source` and `symbol` (verified by `wiki check`).
- **`decision`**: ADR card capturing `choice`, `alternatives`, `rationale`, `tradeoffs`, and `basis` (`documented` vs `inferred`).
- **`callout`**: Highlighted `invariant`, `boundary`, `warning`, or `note` card.
- **`tabs` / `metrics` / `term` / `code` / `details` / `design-showcase`**: Multi-perspective tabs, KPI summary tiles, inline glossary terms, titled collapsible code excerpts, supporting details, and multi-board UI links.

## 2. Open-by-Default Inline `html lumine` Canvases

Use `html lumine` when readers benefit from changing inputs to see how a rule behaves. Put the block directly in a RepoWiki page. Both `title` and the initial `height` are optional. No separate folder or registry is required.

````markdown
```html lumine title="Permission check" height="200"
<div class="card">
  <label><input id="admin" type="checkbox"> Administrator</label>
  <p id="result">Delete unavailable</p>
</div>
<script>
  const admin = document.getElementById('admin');
  const result = document.getElementById('result');
  admin.addEventListener('change', () => {
    result.textContent = admin.checked ? 'Delete available' : 'Delete unavailable';
  });
</script>
```
````

To reuse a canvas from the same page, use `type: explainer` in a `yaml lumine` block. For a canvas with `id="gate-demo"`, set `asset: inline:gate-demo`, include a `text` caption and optionally pass parameters in `input`. Both paths use the same canvas component. A standalone demo only needs the `html lumine` block.

- **Strictly Offline Sandbox**: Runs inside `sandbox="allow-scripts"` with zero external CDN requests, zero network access, and zero host DOM access. Always include equivalent prose conclusions in the surrounding Markdown.
- **Built-In Offline UI Tokens (`LUMINE_CANVAS_UI_CSS`)**: Writing an HTML fragment (without a full `<!doctype html>` wrapper) automatically injects Lumine Reader's offline warm-paper CSS variables (`--bg`, `--surface`, `--surface-muted`, `--border`, `--ink`, `--muted`, `--accent`, `--accent-soft`, `--success`, `--warning`, `--danger`) and clean component primitives (`.card`, `.lumine-card`, `.grid-2`, `.grid-3`, `.tabs`, `.tab-btn`, `.tab-btn.is-active`, `.btn`, `.btn-primary`, `.badge`, `.badge-accent`, `.badge-ok`, `.badge-warn`, `.badge-danger`, `.callout`, `.stat`, styled `<table>`) plus automatic `ResizeObserver` height syncing.

## 3. Native 5-Color GFM Alerts & Blueprint Badges

Lumine Reader natively renders pure Markdown GFM Alerts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`) with minimalist 4px semantic left bars (`#2563eb`, `#16a34a`, `#7c3aed`, `#d97706`, `#dc2626`) and highlights `[NEW]`, `[MODIFY]`, and `[DELETE]` tags inside headings and task checklists. Use Markdown alerts for notices in prose. Do not style them with inline `<div style="...">` tags.
