---
name: lumine-design
description: 为涉及界面、交互或视觉体验的变更制作离线可审阅的设计预览，原生支持多页 HTML 原型、Open Artifacts 设计工程目录与原位前端页面三种形态，并在 Lumine 阅读器中直接预览或查看文件与从 specs/ 一键跳转。
---

# lumine-design：多形态视觉与交互设计

## 三种一等公民设计形态

不要把设计硬编码成单个 `prototype.html`。根据任务复杂度和现有前端工程条件，自由选择或组合以下三种形态，**Lumine 阅读器**（`./.lumine/cli wiki reader start` -> `方案与计划` -> `设计预览`）均原生支持：

1. **多页 / 多态离线 HTML 原型（默认推荐，零外部插件依赖）**
   - 放置在 `docs/plans/<方案名称>/design/` 下，可包含任意多个 `.html` 文件（例如 `01-总览.html`、`02-编辑抽屉.html`、`03-空态与异常态.html`），也包括从外部工具导出的单文件自包含 `.html` 预览。
   - **严格离线自包含**：所有 CSS/JS 内联书写，**禁止引用任何外部 CDN**（确保在 Lumine 阅读器严格 CSP 沙箱及无网环境下稳定渲染）。
   - 阅读器自动扫描 `design/*.html`，提供画板切换条、铺满舞台预览、查看源码、新标签页打开与全屏预览；如需手机端交互，可单独添加手机端画板文件（如 `02-手机端.html`）。
2. **Open Artifacts 设计工程目录（可选，官方项目：[openartifactsai/open-artifacts](https://github.com/openartifactsai/open-artifacts)）**
   - 遵循 `references/open-artifact.md` 的零耦合协作边界：共享目录约定放在 `docs/plans/<方案名称>/design/open-artifacts/<名称>/`（向下兼容历史路径）。
   - **已安装 Open Artifacts 时**：创建、编辑、校验与导出 **100% 遵循本机已安装的 Open Artifacts 自身 `SKILL.md` 与工具动态返回的 `instructions`**，切勿套用过时格式。
   - **未安装 Open Artifacts 时**：常规界面设计直接采用第 1 种离线 HTML 原型或第 3 种原位前端页面；仅当用户明确要求创建或实时编辑 Open Artifacts 产物时，查阅官方仓库 `https://github.com/openartifactsai/open-artifacts` 最新文档核对当前宿主兼容方式并告知用户，**绝不静默安装**。
3. **原位前端页面（推荐用于已有成熟组件库与路由的业务前端）**
   - 直接在业务前端工程内编写/调整真实页面组件与路由，并在 `specs/<模块规格名>.md` 中用 `yaml lumine` 块（`type: design-showcase`，`kind: in-place`）登记 `label`、`routeUrl`、`componentPath`、`states`（如 `default` / `loading` / `empty` / `error`）。
   - 阅读器将其渲染为原位预览卡片，支持一键打开本地开发路由及一键跳转查看组件源码。

## 设计质量与回写规范

- 首份设计交付时创建或补齐 `design/README.md`。在 `## 设计目录` 下用列表或表格链接 HTML 原型、Open Artifacts 工程目录或规格里已登记的原位页面。后续增删或改名时同步更新链接，保留原有顺序。无设计产物时无需占位。
- 明确覆盖正常态、空态、加载态、异常态与窄屏适配，不留占位假文案（`TODO` / `placeholder` / `待开发`）。
- 视觉与交互方案经人类审阅确认后，**必须**用相对链接把最终原型、Open Artifacts 工程目录或原位页面及核心交互决策回写到对应的 `docs/plans/<方案名称>/specs/<模块规格名>.md`（从 `specs/` 向上一层，例如 `[工作台概览](../design/01-总览.html)` 或 `[设计工程](../design/open-artifacts/排期工作台)`），确保 `specs/` 始终是团队共享的契约真源。
