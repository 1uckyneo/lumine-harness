---
name: lumine-design
description: 为界面、交互或视觉方案制作可审阅的设计，支持离线 HTML 原型、Open Artifacts 设计工程和原位前端页面。在 Lumine 阅读器里检查设计，把确认的交互规则写回 specs/。
---

# lumine-design：制作与审阅设计

编写设计说明和记录评审结论时，读 `writing-guides/writing.md`。撰写、修改或审阅界面文案时，读 `writing-guides/ui-copy.md`，仅用于核对文字。路径相对于项目根目录下 `.lumine/root.json` 指定的 `runtime` 目录，未指定时用 `.lumine`。

## 明确这次要解决的问题

先看对应规格，确认谁在什么情况下使用界面，哪些取舍需要用户判断。沿用已有的品牌、组件和设计规范，尊重用户选用的设计 Skill 和工具。比较多个方案时，让用户在相同数据下完成同一件事，说明每种做法会怎样影响操作。

例如，试着筛选列表、打开详情并返回，检查筛选条件和页码是否保留。若返回规则未定，标明预览采用的假设，供用户比较。

## 选择预览方式

可按需组合以下方式。用户要求打开 Lumine 阅读器时，运行 `./.lumine/cli wiki reader start`，在 **Lumine 阅读器** 的“项目方案”中打开“设计预览”。

1. **离线 HTML 原型**适合没有现成前端或需要快速比较多个页面和状态的项目，也是默认推荐方式。在 `docs/plans/<方案名称>/design/` 放一个或多个独立的 `.html` 文件，也可使用外部工具的单文件导出。内联 CSS 和 JS，不依赖外部 CDN，确保在离线沙箱中可用。阅读器会扫描 `design/*.html`，支持切换画板、查看源码、新标签页打开和全屏预览。
2. **[Open Artifacts](https://open-artifacts.ai/zh/) 设计工程**可放在 `design/open-artifacts/<名称>/`。遵循本机 Open Artifacts 的 `SKILL.md` 和工具返回的 `instructions`。未安装时可采用离线原型或原位页面，无需安装插件。工程共享、兼容路径和用户明确要求实时编辑时的处理见[团队协作说明](references/open-artifact.md)。
3. **原位前端页面**适合已有组件库和路由的项目。经授权在真实工程里使用现有组件、主题和模拟数据预览交互，按确认范围接入业务。在 `specs/<模块规格名>.md` 的 `yaml lumine` 块中用 `type: design-showcase` 和 `kind: in-place` 登记 `label`、`routeUrl`、`componentPath`、`states`。阅读器可打开本地路由或跳转到组件源码。

## 检查并记录设计

- 首次交付设计时维护 `design/README.md`。在 `## 设计目录` 下用列表或表格链接 HTML 原型、工程目录或登记原位页面的规格。增删、改名时同步链接，保留原有顺序。没有设计产物时无需占位。
- 用真实长度的内容检查正常、空白、加载和出错状态，核对窄屏表现。不要向用户展示 `TODO`、`placeholder` 等占位文字。
- 核对用户确认的交互和关键状态。把结论和相对链接写回 `docs/plans/<方案名称>/specs/<模块规格名>.md`，如 `[筛选原型](../design/筛选.html)` 或 `[设计工程](../design/open-artifacts/筛选)`。只讨论时在对话中说明建议，不写文件。
- 如果设计与已有规则冲突，先分清是原型偏差还是规则有变。对已确认的变化，同步受影响的规格、验收标准和已有任务，未决定的选项仍保持待定。设计确认只覆盖这些约定，实装页面交付时由 `lumine-run` 核对本版行为。
