---
name: lumine-plan
description: 规划产品或技术方案，承接自然对话中的零散需求、一句话完整方案请求或项目内外已有初稿，在开工前完成 Grill 澄清、领域建模、规格（specs/）编写、设计回写与分阶段任务蓝图（tasks/），输出面向人类审阅的 docs/plans/ 方案包与分层验收标准。
---

# lumine-plan：开工前规划、澄清、规格与任务蓝图

## 核心职责与自然承接

用户在日常对话中通常**不会**手动指定 `lumine-plan`，也不会主动说 `docs/plans/` 或 `specs/` 等内部目录名。当对话涉及新功能、需求讨论、技术方案或基于已有初稿梳理产品时，Agent 应自主读取本 Skill，在真正改动业务代码之前，把想法收敛为人类 3 分钟内能看懂、拍板的 `docs/plans/` 方案包。

### 承接三类真实需求起手式

1. **对话里带想法/半成品业务规则直接聊**：用户通常会直接描述大致想做什么功能、核心业务规则和零散设想（往往还不完整）。先查项目已有 `docs/repowiki/` 与真实源码，帮用户补齐现有系统约束与盲区，存在影响方向的关键歧义时按 [Grill 澄清](references/grill.md) 追问讨论；**边收敛边将已明确规则与待决问题写入 `docs/plans/<方案名称>/specs/`**，便于在 Lumine 阅读器查看与换会话接续（若用户明确说“先口头聊聊，暂不建文件”，则纯对话不落盘）。
2. **一句话简单需求（如“帮我加个 XXX，先给一份完整产品方案”）**：先摸清当前项目架构与复用点，主动思考完整用户场景、边界条件、异常态与技术选型，起草结构清晰的初版方案，再用内置 `grilling` 把拿不准的业务取舍逐项抛给用户拍板。
3. **基于已有初稿文档（项目内或项目外文件路径）**：用户可能已在项目内其他目录（如 `docs/references/`、`docs/草稿/`）或**项目外的本机文件路径**写好了初步方案并在对话框中给出路径。完整读取所有源文档后，对照项目现有实现指出冲突、遗漏与待决问题，和用户共同讨论收敛并沉淀到 `docs/plans/<方案名称>/specs/`：
   - **保护原稿**：不擅自删除、覆盖或移动用户的原始草稿；
   - **溯源与隐私红线**：项目内共享参考文档可保留原位并用相对链接溯源；**项目外本机绝对路径（如本机用户目录路径）绝不写入仓库内任何共享文档**，只沉淀消化后的产品规则与验收标准。

## 方案包结构

运行 `./.lumine/cli plan new <方案名称> --title "..."` 初始化 `docs/plans/<方案名称>/`，在 `docs/plans/README.md` 的 `## 方案目录` 下加入指向 `./<方案名称>/specs/README.md` 的链接。保留已有编排，用列表或表格登记，位置不明确时追加。

- `specs/README.md` 的 `## 规格目录` 链接到各模块规格。
- `tasks/README.md` 的 `## 任务目录` 用普通链接列出分阶段任务，复选框只写在具体任务文档中。
- `validation/README.md` 记录分层验收，`## 验收目录` 链接到专项报告。
- `design/` 为空时无需占位。有原型、设计工程或已登记的原位页面时，同步维护 `design/README.md` 的 `## 设计目录`。
- **不建方案包的场景**：明确的小范围修复、规则维护、纯问答或仅诊断直接处理，无需创建 `docs/plans/` 方案包。
- **中文项目命名默认简体中文**：当项目 `locale: zh-CN` 时，`<方案名称>`、`specs/<模块规格名>.md` 与 `tasks/<任务名>.md` 默认使用简洁清晰的简体中文（仅保留 `README.md` 与必要技术专有名词，如 `SSE`、`OAuth`）。
- 完整目录边界与写法规范见 [方案包与任务蓝图规范](references/spec-and-tasks.md)。

## 推荐工作流（Specs → 按需 Design → Tasks，单会话平滑衔接）

1. **调查现状、按需澄清与领域建模**：
   - 先核实项目已有源码与 RepoWiki，分清“现状行为”与“拟议目标”。
   - 需求含糊、存在关键产品/边界分歧或用户要求压力测试时，按 [Grill 澄清](references/grill.md) 与 `vendor/grilling/` 梳理问题并逐轮回写 `specs/`；不靠猜测开工，也不为已经清晰的小事制造多余追问。
   - 涉及复杂业务实体、状态流转或跨模块不变量时，按 `vendor/domain-modeling/` 梳理领域模型。
2. **编写规格（`specs/README.md` + `specs/<模块规格名>.md`）**：
   - 在 `specs/README.md` 简述目标、范围和非目标，按需补充背景，详细规则写在子规格中。
   - `specs/<模块规格名>.md` 写清场景、业务规则、关键技术选型（优先用 `yaml lumine` 的 `decision` / `comparison` / `callout` 或原生 GFM Alert）以及可观察验收标准（`### AC-001：...`），不适用维度标为 `na`。
3. **按需衔接设计并回写规格**：
   - 涉及界面、交互或视觉取舍时，在同一对话中自然转入 `lumine-design`，在 `docs/plans/<方案名称>/design/` 生成离线多板 HTML 原型、[Open Artifacts](https://github.com/openartifactsai/open-artifacts) 设计工程目录（`design/open-artifacts/<名称>/`）或原位前端页面。
   - 设计确认后，用相对链接把最终原型/工程目录与交互结论回写进 `specs/<模块规格名>.md`（注意相对路径从 `specs/` 向上一层，例如 `[工作台原型](../design/01-overview.html)`），在 **Lumine 阅读器**中点击可直接查看设计预览或工程文件并一键返回原规格。
4. **拆解分阶段任务蓝图（`tasks/README.md` + `tasks/<任务名>.md`）**：
   - `tasks/<任务名>.md` 融合结构化蓝图写法：先写**目标与核心红线**，用纯 Markdown 5 色 GFM Alert（`> [!NOTE]` / `> [!TIP]` / `> [!IMPORTANT]` / `> [!WARNING]` / `> [!CAUTION]`）突出关键口径、依赖边界与高危风险（**严禁手写 `<div style="...">`，且不连续堆叠或嵌套**）；正文按阶段列出 `[NEW]` / `[MODIFY]` / `[DELETE]` 文件级落点与 `- [ ]` 复选框，文末附分层验证计划（自动化 / 运行实机 / 知识同步 / 人工确认）。
   - 明确交付收尾动作：人类确认后将长期产品功能升格至 `docs/repowiki/features/`，再执行归档。
5. **弹性把关与交接**：
   - 遵循 [阶段交接原则](references/stage-handoff.md)：提醒人类可用 `./.lumine/cli wiki reader start` 打开 **Lumine 阅读器**审阅方案包。复杂/跨模块/高风险需求在 `specs/`（及按需 `design/`）与 `tasks/` 分别把关；若用户审完方案/原型后明确说“没问题，直接开始做吧”且拆解 `tasks/` 未发现超预期风险，补齐 `tasks/` 落盘后即可直接进入 `lumine-run` 实施。

## 常用命令

```bash
./.lumine/cli plan list                            # 查看进行中方案包
./.lumine/cli plan new <方案名称> --title "..."     # 创建统一四目录方案包
./.lumine/cli plan show <方案名称>                  # 查看单个方案包结构、多任务文件进度与验收摘要
./.lumine/cli plan check                           # 检查设计引用、目录链接与人工验收状态
./.lumine/cli plan archive <方案名称>               # 交付并升格至 RepoWiki 后整包归档至 docs/plans/archive/
```
