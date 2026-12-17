# Lumine Harness v3.7.0–v3.10.0 与 LearnSpace 升级审查报告（含双报告交叉对比）

- **审查方**：Antigravity（Gemini 4 Neon Extra High）
- **审查日期**：2026-12-16
- **修订说明**：2026-12-16 经五轮交叉复审更新（用户已明确下一版为 **`v4.0.0`**、交付时均优先独立审查且连续小修合并审、离线导出遵循“所见即所得”不按 `.gitignore` 静默过滤；同步纳入 Codex 第四轮 P1 摘要覆写复现、跨宿主子智能体机制核查与双方收敛后的最终建议清单）
- **对比对象**：[ChatGPT Codex（GPT-6.3 Astra Ultra）审查报告](ChatGPT-Codex-GPT-6.3-Astra-Ultra-审查报告.md)
- **审查范围**：
  - 上游 `lumine-harness`：`v3.6.3 → v3.10.0`（核心 Runtime、`harness-manager` 跨项目生成器、Lumine 阅读器前端、4 套中英文日常 Skill、`.lumine/writing-guides/`、采用与交付参考文档、发布防回归脚本及《架构演进与反膨胀宪章》合规度）
  - 下游 `learn-space`：提交 `43c87d5..47420bf`（7 个升级提交，含 RepoWiki、首版产品方案、托管文件完整性与本地 Lumine 阅读器 `1440×900` 实机审查）

---

# 第一部分：Antigravity（Gemini 4 Neon Extra High）独立审查结果

## 1.1 总体评价与硬指标基线

**总体判断**：这轮从 `v3.6.3` 到 `v3.10.0` 的连续演进方向正确、工程克制，很好地守住了《架构演进与反膨胀宪章》；在文档表达、图解清晰度、离线分发和方案阅读体验上均有实质提升，整体骨架已经能支撑 LearnSpace 里程碑 1 及后续新项目开发。但在**阅读器/解析器运行态、跨项目生成器适配、双语 Skill 资产与防回归脚本**四个层面，共审查出 **9 项需要收口的具体缺陷或短板**（其中数项在二轮交叉复审中结合实测与历史设计记录完成了口径校准，均已在对应条目注明）。

### `learn-space` 硬指标核查基线

| 检查项 | 结果 | 实测依据 |
| --- | --- | --- |
| 托管文件完整性（`.lumine/managed.json`） | 通过 | 107/107 项 SHA-256 校验全部匹配，0 漂移，确认经官方发布/升级链路落盘、无手改编译产物 |
| 统一门禁（`./.lumine/cli verify`） | 通过（6/6） | `health`、`wiki`、`plans`、`pnpm typecheck`、`pnpm lint`、`pnpm test` 全部通过 |
| 知识审计与变更透视 | 通过 | `./.lumine/cli wiki audit` 0 error / 0 warning；`./.lumine/cli wiki lens` 待同步 0；`./.lumine/cli plan check` 通过 |
| 全仓构建（`pnpm build`） | 通过（8/8） | 全部 3 apps + 5 packages 构建通过 |
| 全仓链接扫描（45 篇 Markdown） | 通过（0 断链） | 顺带修复了 `docs/plans/archive/Lumine工作流接入与升级/` 此前遗留的相对路径层级错误 |
| 依赖矩阵真源核对 | 100% 吻合 | 逐包比对 8 个 `package.json` 与 `src/` 非测试源码导入，[项目结构与包边界](../../repowiki/architecture/项目结构与包边界.md) 的 16 条直接依赖状态（5 条 `已导入`、1 条 `仅类型`、10 条 `仅声明`）全部准确 |
| 首版方案重写保真度 | 规则基本无损 | 核对 [首版产品方案/specs/](../../plans/首版产品方案/specs/README.md) 6 份规格与 4 份任务 diff，大幅去除公文腔/翻译腔，关键数值、红线与技术基线（10 MB 分片、SHA-256 去重、Gotenberg 字体映射、3 人热点阈值、4 类外发、离线 7 项基线等）均保留（权限表述细节见第二部分 Codex 补充） |
| 本地阅读器实机（`1440×900`） | 0 报错 / 0 外联 | 全程无 `console.error` / `pageerror`，无 HTTP 4xx/5xx，无第三方外联请求 |

---

## 1.2 `lumine-harness` 本身做得非常好的地方

1. **安全、可恢复的迁移模型与无状态 Stop Gate**
   - `inspect → 带 SHA-256 签名的 proposal → 用户确认 → 原子写入 + .lumine-migrations 恢复日志`，只覆盖指纹匹配的受管文件，不覆盖人工维护的 `AGENTS.md` 与 `docs/`。
   - `workspace-gate.ts` 结合 Git 工作区指纹、`verify-receipt.json` 与 1-shot 熔断，纯问答与纯文档改动静默放行，改代码必提醒验证但不死循环，把“质量守门”与“不打扰”平衡得很好。
   - `references/dev-servers-recipe.md` 按需给有服务的项目动态生成专属 Skill（带 6 条进程归属与防孤儿硬合同），不膨胀公共 Core。
2. **新增 `.lumine/writing-guides/` 抽象精准（`v3.10.0`）**
   - `writing.md`（29 行）和 `ui-copy.md`（23 行）不喊空洞文风口号，直接用同一条“活动满员候补”规则示范同一事实在 `specs/`、`design/`、`tasks/`、`validation/` 和使用指南中各自回答什么问题，并用正反例表给出界面文案边界。
3. **4 套日常 Skill 方法论升级明显**
   - `lumine-plan` 明确支持从零目录/无技术栈起草、明确用户可能直接编辑规格（续聊前须重读）、内置 `grill.md` 按依赖树追问且不把沉默当同意；
   - `lumine-design` 强调“用相同数据完成同一件事来比较方案”，尊重用户既有组件库与外部设计工具；
   - `lumine-run` 强调验收证据必须写清“条件 + 操作 + 实际结果 + 证据位置”，严禁代填人工验收；
   - `lumine-knowledge` 的 `建库与构图规范.md` 明确区分“设计关系 / 清单声明 / 源码值导入 / 仅类型导入 / 实际调用”，有效抑制 AI 看 `package.json` 编造调用链的幻觉。
4. **Mermaid 正交后处理、零依赖离线导出与沙箱字体安全边界过硬（`v3.7.0 ~ v3.7.2`）**
   - `reader-flowchart.ts`（207 行）针对 Mermaid/Dagre 的分组贴边、箭尾贴框、连线穿标题与分泳道直角布线做了精准 SVG 后处理；
   - `offline-download.ts`（编译产物 85 行）直接基于 Node 原生 `zlib`（`crc32` + `deflateRaw`）拼装标准 UTF-8 ZIP，零新增依赖；
   - `explainers.ts` 的 `explainerFonts` 向隔离沙箱 iframe 注入离线字体时逐个核验 `manifest.json` SHA-256 与 `wOF2` 魔数，白名单重建 `@font-face` 且仅放行 `127.0.0.1:<port>/fonts/`；
   - `v3.9.1`「项目方案」改为点开详情收起列表、全宽展示并配「← 返回总览」，阅读长规格体验明显改善。

---

## 1.3 `lumine-harness` 上游查出的 9 项具体问题（含源码定位与二轮校准）

> 下文上游路径均以 `lumine-harness` 仓库根目录为起点（标 `lumine-harness:` 前缀）。

### A. 阅读器前端与核心 Runtime（3 项）

#### 问题 1：【高优 Bug】`plans-manager` 提取 AC 描述时硬截断 3 行且拼坏列表
- **位置**：`lumine-harness: skills/lumine-harness/src/harness/core/plans-manager.ts`（分发产物 `.lumine/core/plans-manager.mjs#L160-L170`）
- **根因**：`if (descLines.length >= 3) break;` 后接 `descLines.join(" ").slice(0, 320)`。
- **复现现象**：当 `specs/` 中的 `### AC-xxx` 采用 4 条以上有序/无序列表（`v3.10.0` 写作指南正鼓励拆清单）时，阅读器「项目方案 → 分层验收」表格中的 `AC-001 ~ AC-004` **全部在第 3 步后静默截断**（无省略号提示，丢失第 4、5 步），且 `join(" ")` 将多行列表挤成一行，导致 `reader-plans.tsx` 的 `<InlineMarkdown>` 将开头 `1.` 解析成缩进的单条 `<ol><li>`，`2.` 与 `3.` 挤在同一段内。
- **修复建议**：取消 3 行硬截断，保留多行换行或在表格中提供完整的分步展示/展开交互与原文链接。

#### 问题 2：【中 · 经二轮校准】`html lumine` 自适应高度存在边框误差、缩短留白与上下限不一致
- **位置**：
  - `lumine-harness: skills/lumine-harness/src/harness/wiki/explainers.ts#L13`
  - `lumine-harness: skills/lumine-harness/src/browser/reader-article.tsx#L74`
- **初审观察**：本地 `1440×900` 侧栏 + TOC 布局下（画布内宽约 `730px`），[项目总览](../../repowiki/README.md) 的「按开发任务查找源码入口」画布由 `300px` 切到「接入业务数据」（内容高 `321.8px`）时底部出现约 `22px` 溢出；且发送端高度上限为 `1200`，宿主页上限为 `1100`。
- **二轮交叉复审校准**：Codex 用发布态字体与无头 Chromium 做了对照实测：`1440×900` 宽栏（内宽 `832px`）两项等高，`1100×900` 窄栏（内宽 `712px`）下 `html` 与 `body` **都会触发回调**，实际偏差还叠加了上下边框 `2px` 差值、内容从高切回矮时 `documentElement.scrollHeight` 受原视口下限约束留下底部空白，以及 `1200` vs `1100` 上限不统一。因此单改监听对象不足以证明彻底修复。
- **修复建议**：按 P2/P3 合并修复并补充覆盖**增高、缩短、边框盒计算、统一两端高度上限**四项场景的回归测试。

#### 问题 3：【中 · UI 瑕疵】`statusAwareCode` 在“状态词典对照表”中造成中文标签重复
- **位置**：
  - `lumine-harness: skills/lumine-harness/src/browser/reader-alerts.tsx#L172-L177`
  - `lumine-harness: skills/lumine-harness/references/collaboration-guide.md#L134-L143`
- **复现现象**：`statusAwareCode` 把全文任意位置的行内 `` `passed` `` / `` `failed` `` / `` `pending` `` / `` `unverified` `` / `` `approved` `` / `` `na` `` 一律渲染成 `<abbr>通过 <code>passed</code></abbr>`。在验收报告正文中很清晰，但在协作指南底部的「每个验收结果代表什么」对照表中，第 1 列「显示」已是 `通过`、`已验收`，第 2 列「状态值」又被渲染成 `通过 passed`、`已验收 approved`，造成语义重复；且紧邻的上方「方案现在到哪一步了」表（`` `draft` `` 等）展示为纯代码胶囊，两张相邻表格视觉割裂。
- **二轮联动新发现**：Codex 复核此组件时顺带挖出 `STATUS_TERMS` 未做 `Object.hasOwn` 防护、行内写 `` `constructor` `` 会直接导致阅读器渲染崩溃的 **P2 Bug**（详见 [2.4 节](#24-二轮交叉复审新挖出的-3-项高价值发现含-antigravity-补查扩大面)）。
- **修复建议**：将协作指南状态词典表「状态值」列展示为纯原值或合并冗余列（正文仍保留本地化胶囊），同时一并修掉 `statusTerm` 的原型链查表崩溃。

---

### B. 跨项目生成器与验证门禁（3 项）

#### 问题 4：【中 · 经二轮校准】`renderRootTemplate` 对 v3 `guides/` / `norms` 缺少自动接线，仅探测旧路径 `engineering/README.md`
- **位置**：`lumine-harness: skills/lumine-harness/src/scripts/harness-manager-main.ts#L409-L420`
- **现状代码**：`const standardsEntry = slash(path.join(project.wiki.root, "engineering/README.md"));`
- **后果与二轮校准**：对于只有 v3 `guides/` 或已在 `.lumine/wiki-navigation.json` `norms` 声明规范的新项目，模板不会自动接线，`AGENTS.md`「规范入口」会退回“尚未声明规范附件”。同时认可 Codex 复核指出的两项边界：① `adoption-manager.test.ts#L305-L335` 专门保留了对既有非空 `engineering/README.md` 的向后兼容；② 不应仅凭目录存在就把 `guides/` 下的全部指南自动设为强制规范（例如 LearnSpace 的 [AGENTS.md](../../../AGENTS.md) 列出 5 份按任务必读资料，而 `.lumine/wiki-navigation.json` `norms` 列 3 份专项规范）。
- **修复建议**：保留已有非空 `engineering/README.md` 兼容，优先对接 `.lumine/wiki-navigation.json` 中已明确声明的 `norms`，并在采用阶段提示 Agent 核对哪些 `guides/` 属于强制授权规范。

#### 问题 5：【中 · 经三轮分工校准】`inspectTarget` 存在无依据推断，且与 `wiki blueprint` 重复猜测项目形态
- **位置**：`lumine-harness: skills/lumine-harness/src/scripts/harness-manager-main.ts#L181-L293`、`src/harness/wiki/blueprint.ts#L530-L537`
- **三处已复现现象**：
  1. **多目录仓根扫描空缺**（L278–L293）：`candidateVerifyCommands` 只扫根 `package.json` 和根 `go.mod`，像 `server/go.mod` + `web/package.json` 型双目录仓返回空 `[]`。
  2. **把纯库/CLI 或空 Compose 误判为后端/数据库**（L215–L218, L258, L325）：存在普通库 `go.mod` 或工具 `pyproject.toml` 即同时判为 `backend-only` 与 `database = true`，且对无运行入口的子目录 `go.mod` 推荐 `go run .`；仅有空 `services: {}` 的 Compose 文件也会误报 `database = true`（未判 `backend-only`）；`wiki blueprint` 也会见 `go.mod` 即加后端标记。
  3. **`docker-compose` 混入 `candidateDevServices`**（L273–L276）：虽“扫描发现候选（`container-stack`）”与“`dev-servers-recipe.md#L10-L22` 核实后按需生成”是两步、未自动接管容器，但混列在业务开发服务里易误导 Agent。
- **修复建议（三轮校准后撤回“扩展逐语言推荐表”）**：**不再在 Core 内维护逐语言/逐框架的验证命令推荐规则表**（否则既违反反膨胀宪章，也容易绕过根 `Makefile`/CI 准备环境或猜错子目录定制脚本）。改为「程序报事实 → Agent 一次性核定写进 `.lumine/project.json` → 程序重复执行」：停止无依据的 `backend-only`/`database=true`/`go run .` 断言、将基础设施与业务服务分开呈现、把客观存在的子目录/子仓清单文件与脚本键枚举给 Agent 核实，同时保留既有 `candidateVerifyCommands` 接口兼容。

#### 问题 6：【低中 · 门禁提示不足与误判】非 Git 目录提示不足，且 `docs/references/` 非文本附件会触发代码门禁
- **位置**：`lumine-harness: skills/lumine-harness/src/harness/core/verify-runner.ts#L67-L68, L99-L105`
- **两处边界问题（含二轮校准）**：
  1. **非 Git 目录**：按上游 `无状态验收与停止门禁.md#L162-L167` 与 `change-lens.ts#L74-L75`，无 Git 登记目录跳过增量属于既定设计取舍（主动执行 `verify` 仍跑其余检查），但当前输出未明确提示“缺少增量变更依据”，易让使用者误以为 Stop Gate / `taste` 正在兜底。
  2. **参考附件误判**：`changedCodeFiles` 排除了 `docs/` 下的 `.md/.txt` 与若干旧路径，但未处理 `docs/references/` 下的 `.docx`、`.pdf`、`.png` 等静态参考附件，新增这些文件会被算入 `changedCodeFiles` 并触发代码验证提醒（Codex 已隔离复现确认）。
- **二轮联动新发现**：Codex 复核本题时顺藤摸瓜挖出同文件 L70–L93 在 Git 默认 `core.quotePath=true` 下**中文路径导致 Stop Gate 漏报验证的 P1 Bug**；我进一步补查 `change-lens.ts` 确认其同样中招（详见 [2.4 节](#24-二轮交叉复审新挖出的-3-项高价值发现含-antigravity-补查扩大面)）。
- **修复建议**：对 `docs/references/` 按附件类型排除非代码文件（保留对可执行脚本的检查）；在非 Git 目录下运行 `verify` 时明确提示缺少增量依据；同步根治中文路径解析（见 P1）。

---

### C. 双语 Skill 资产、残留与防回归脚本（3 项）

#### 问题 7：【中 Bug】英文版 `adoption.md` 有一处跨语言错链指向中文交付文档
- **位置**：`lumine-harness: skills/lumine-harness/references/en/adoption.md#L4`
- **事实**：第 4 行链接为 `../../assets/skills/lumine-knowledge/references/delivery.md`（**中文版**），而同一文件第 40 行链接的才是正确的英文版 `../../assets/locales/en/skills/lumine-knowledge/references/delivery.md`。
- **修复建议**：将第 4 行更正为英文路径，并在 `check-skill-package.sh` 增加 `references/en/` 禁止链回中文 `assets/skills/` 的防回归校验。

#### 问题 8：【低 · 旧词残留与校验缺口】两份 `maintenance.md`、`runtime-checks.md` 与 `check-skill-package.sh`
- **行业特化残留**：`lumine-knowledge/SKILL.md` 已将防误触表述中性化（不绑定特定行业），但两份参考文档漏改：
  - 中文：`lumine-harness: skills/lumine-harness/assets/skills/lumine-knowledge/references/maintenance.md#L15`（“因为教育/学习/内容类业务项目本身可能就存在同名的业务功能模块”）
  - 英文：`lumine-harness: skills/lumine-harness/assets/locales/en/skills/lumine-knowledge/references/maintenance.md#L14`（`(e.g., education or learning platforms)`）
- **内部黑话残留**：`lumine-harness: skills/lumine-harness/references/runtime-checks.md#L11` 仍写着“审计 9 大支柱”。
- **脚本漏检**：`lumine-harness: skills/lumine-harness/scripts/check-skill-package.sh#L37` 对 `lumine-design` 仅断言引用了 `ui-copy.md`，漏校验 `writing.md`（实际正文同时引用了两份）。

#### 问题 9：【5 套 Skill 实战质量、体验与体量专项审查】方法论升级扎实，但存在 2 处 Skill ↔ Runtime 契约断层与若干体验短板

- **实测体量变化（`v3.6.3` `43c87d5` → `v3.10.0` `47420bf`，不含 `vendor/`）**：

| 模块 | `SKILL.md` 变化 | 含 `references/` 总字数 | 观察 |
| --- | --- | --- | --- |
| `lumine-plan` | 59→47 行（3,986→2,557 字，-36%） | 11,961→10,263 字（-14.2%） | 入口与 `stage-handoff.md` 真正变精炼 |
| `lumine-design` | 28→29 行（1,844→1,659 字，-10%） | 3,134→2,505 字（-20.1%） | `open-artifact.md` 精简明显 |
| `lumine-run` | 36→39 行（2,494→2,469 字，-1%） | 2,494→2,469 字（-1.0%） | 旧话精简但新增两大段归档目录维护细则 |
| `lumine-knowledge` | 49→52 行（2,996→3,202 字，+7%） | 20,900→21,935 字（+5.0%） | 独占四套日常 Skill 体量的 56% |
| 新增 `.lumine/writing-guides/` | — | 0→2,065 字 | 4 个 Skill 首段均要求按需额外读取 |
| **合计** | 11,320→9,887 字（-12.7%） | **38,489→39,237 字（+1.9%）** | 入口更清爽，存量总字数略增（实际按需读入视任务而定） |

- **逐个评估 5 套 Skill 对未来开发质量与协作体验的实际影响**：

| Skill | 质量与体验亮点 | 存在的契约断层或体验短板 |
| --- | --- | --- |
| **`lumine-harness`（入口与生成器）** | 迁移提案签名 + 原子写入 + `.lumine-migrations` 恢复机制很稳；`dev-servers` 配方不膨胀 Core；强制先核实再改文件 | 见问题 4–7：`renderRootTemplate` 对 v3 `guides/`/`norms` 缺少自动接线；`inspectTarget` 对多子目录仓/多语言 `candidateVerifyCommands` 漏检、误判纯 CLI 为后端、基础设施混入 `candidateDevServices`；英文 `adoption.md#L4` 错链中文 `delivery.md` |
| **`lumine-plan`** | **改得最好**：支持空目录/无技术栈起草、明确用户可能直接编辑规格（续聊前须重读）、`grill.md` 按设计树追问且不把沉默当同意、弹性把关体验顺滑 | **Skill ↔ Runtime 断层**：`references/spec-and-tasks.md#L80-L89` 要求用行内代码写 6 个状态（含 `` `unverified` ``），且鼓励分步写 AC，正好撞上 `plans-manager` 的反引号/`unverified` 解析错列与 AC 3 行截断 Bug |
| **`lumine-design`** | 新增“让评审者在相同数据下完成同一件事来比较方案”，显著提升原型实用度；尊重既有组件库与外部设计工具；清晰区分设计说明（`writing.md`）与界面文案（`ui-copy.md`） | **Skill ↔ Runtime 断层**：`SKILL.md#L26` 教 Agent 在 `design/README.md` 的 `## 设计目录` 链接“登记原位页面的规格”，但当前 `plans-manager` 会对此报 `PLAN_INDEX_INVALID` 且排序失效；原版详尽的多态/窄屏/长文本核查清单被压缩成一句话（L27），约束感偏轻 |
| **`lumine-run`** | 验收纪律扎实：只读诊断不改文件、未授权风险先暂停、验收记录必须写清“条件 + 操作 + 实际结果 + 证据位置”、严禁代填人工验收；自然衔接 `dev-servers`、`verify` 与 `wiki lens` | **归档总览提示偏啰嗦且缺 CLI 辅助提示**：按 `2026-12-15` 既定分工总览由 Agent 维护，但 `SKILL.md#L37-L38` 两大段规则偏长、弱模型易漏改，若 `plan archive` 输出只读缺项提示并精简措辞会更稳；对编码过程小步回归测试纪律着墨较少 |
| **`lumine-knowledge`** | `建库与构图规范.md#L58` 区分“设计关系 / 清单声明 / 源码值导入 / 仅类型导入 / 实际调用”，强力抑制 AI 幻觉；`delivery.md#L9` 升级逐段比对保护人工编辑；`SKILL.md` 防误触表述已去行业化 | 5 个文件共 2.2 万字，信息偏分散；`SKILL.md`（L38–L48）与 `maintenance.md`（L23–L55）重复列了两遍 CLI 命令表；缺少对 `html lumine` 自定义数据（如依赖矩阵 `rows`）在依赖变化时做语义核对的显式提醒；两份 `maintenance.md` 仍残留教育举例 |

- **跨 Skill 共性结构短板与优化建议（经二轮复审校准）**：
  1. **遵循「手写总览归 Agent、只读校验与提示归 CLI」的分工，同时减负 Prompt**（二轮校准）：
     - 结合 Codex 调出的 `2026-12-15` 决策记录，明确尊重“归档时由 Agent 维护可自由书写正文与排序的 `README.md`”这一既定分工，**撤回**此前“让 `plan archive` CLI 自动改写 `README.md`”的建议；
     - 改为：**CLI 保持不碰手写正文，但在 `plan archive` 执行后输出只读的缺项/待更新提示（如列出应移出与应补入的条目建议）**，同时将 `lumine-run/SKILL.md#L37-L38` 精简紧凑，既保住人工排版，又降低弱模型漏改概率。
  2. **写作指南路径说明的权衡（经多轮复审收敛）**：
     - **事实更正**：初审将 4 个日常 Skill 头部表述概括为“把源仓内部路径带进下游业务仓”不够准确——实查 [LearnSpace 设计 Skill](../../../.agents/skills/lumine-design/SKILL.md) 第 8 行仅写了相对路径与默认目录 `.lumine`（“路径相对于项目根目录下 `.lumine/root.json` 指定的 `runtime` 目录，未指定时用 `.lumine`”），并未出现源仓字面路径 `skills/lumine-harness/assets/harness`。
     - **收敛结论**：认同 Codex 的维护成本评估——当前分发器按字节复制且零定位失败，不必为精简一句说明引入分发期模板改写与额外测试面；**保留现有 `root.json` `runtime` 定位机制，仅按需精简说明文字**。
  3. **对齐 Skill 约定与 Runtime 解析器**：修完 `plans-manager` 后，确保 Agent 严格按 `lumine-plan` 和 `lumine-design` 写的每一个格式都能被阅读器与 `plan check` 100% 正确识别。

---

## 1.4 `learn-space` 升级后的专项观察

1. **值得肯定的做法**
   - [项目结构与包边界](../../repowiki/architecture/项目结构与包边界.md) 用 `html lumine` 实现的 3 层 8 包依赖总线图 + 5×5 源码导入矩阵，解决了 Mermaid 面对 16 条跨层依赖时曲线杂乱、入边贴框的问题；状态数据集中维护在顶部 `rows` 对象中，后续里程碑从 `仅声明` 转为 `已导入` 时改动成本极低，体现了 Agent 维护文档 + HTML 丰富表达的优势。
   - [Lumine 协作指南](../../repowiki/guides/Lumine协作指南.md) 按 `v3.10.0` 对齐上游通用通稿，去掉了原教育行业防误触段落；LearnSpace 自身的资料隔离边界清晰收口在 [docs/references/README.md](../README.md) 与 [docs/README.md](../../README.md)。
2. **可按需微调的细节（经二轮校准）**
   - **总览画布高度**：[docs/repowiki/README.md](../../repowiki/README.md) 第 69 行画布在窄栏折行切换时受上游问题 2（边框/增高缩短/上限差）影响，待上游 `explainers.ts` 与 `reader-article.tsx` 联合修复后自动受益。
   - **依赖画布按钮文案与矩阵维护**：点击「显示全部」时恢复上方全量 16 条连线并保留下方矩阵当前选中包（经 Codex 指出，窄屏下一次只展示 1 列，保留当前选中包是必要的），按钮改名「显示全部连线」作为可选文案优化；另经实测证实，向 `apps/api/src/` 新增首次导入 `db` 的文件时，即便 `watch` 命中该页，`lockfile.ts` 因已登记 `sources`/符号未变仍返回 `freshness: 'current'`，进而由 `change-lens.ts` 标为 `syncStatus: 'synced'`，后续里程碑 1 引入真实导入时需由 Agent 对照依赖清单与源码做语义核对。
   - **根 `AGENTS.md` 边界**：[AGENTS.md](../../../AGENTS.md) 第 48 行的教育业务防误触提醒属于 LearnSpace 自身项目约束（不属于上游通稿），可按本项目实际需要保留。

---

# 第二部分：与 ChatGPT Codex（GPT-6.3 Astra Ultra）审查报告的交叉对比

本部分基于两轮完整交叉复审，对照同目录的 [ChatGPT-Codex-GPT-6.3-Astra-Ultra-审查报告.md](ChatGPT-Codex-GPT-6.3-Astra-Ultra-审查报告.md)（含其新增的 2.1～2.5 节），系统呈现**共识项、单方补充经对方复核后的定论、二轮碰撞出的全新高危 Bug、设计分歧对齐结果**，以及最终收敛后的修复优先级清单。

## 2.1 双方独立命中的共识项

| 共识维度 | 双方一致结论 |
| --- | --- |
| 受管文件与依赖矩阵 | 均独立验证 `.lumine/managed.json` 107/107 指纹一致；均核实 LearnSpace 8 包 16 条直接依赖（5 `已导入` / 1 `仅类型` / 10 `仅声明`）与源码 100% 吻合 |
| 核心共同 Bug：`plans-manager` AC 截断 | 均发现 `plans-manager` 仅取 `### AC-xxx` 后前 3 行且截断到 320 字符，导致 LearnSpace 首版方案 17 个验收步骤在阅读器验收表里仅展示 12 步，无省略提示地丢失 4 个场景的后半段检查 |
| 总体升级评价与分工共识 | 均认为 `v3.7.0 → v3.10.0` 在离线阅读、图解清晰度、依赖区分与方案导航上有实质改善，建议 LearnSpace 保留 `v3.10.0`；同时确立共识：**判断与手写文档交给 Agent/模型，确定性校验与写入保护交给程序——正因如此，程序守底线的部分必须修硬** |

---

## 2.2 Antigravity 初审补充项经 Codex 二轮复核后的定论

以下 8 组问题由 Antigravity 在初审阶段独立提出（Codex 初审未覆盖），经 Codex 在其报告 2.3 节逐项复现核验后，双方最终收敛结论如下：

| 序号 | 问题项 | Codex 复核结果 | 双方最终共识与行动 |
| --- | --- | --- | --- |
| 1 | `explainers.ts` + `reader-article.tsx` 画布高度 | **部分校准**：`1100×900` 实测 `html`/`body` 均触发回调，另发现 `2px` 边框差值、缩回短内容时 `scrollHeight` 下限留白与 `1200` vs `1100` 上限差 | 合并修复增高、缩短、边框与上限统一，并补回归测试 |
| 2 | `harness-manager-main.ts` 规范入口 `engineering/README.md` | **部分成立**：新 v3 项目仅靠 `guides/`/`norms` 确无自动接线；但 `adoption-manager.test.ts` 显式保留了存量兼容，且不宜自动把全部 `guides/` 当强制规范 | 保留旧路径兼容；优先对接显式 `norms` 并由 Agent 核对授权规范 |
| 3 | `inspectTarget` 多项目探测与 `docker-compose` | **现象全数确认**（双目录空 `[]`、纯 Go 子库建议 `go run .`、Python CLI/空 Compose 判带库后端）；**分工讨论后达成收敛** | 撤回扩展逐语言命令推荐表；P2 纠正无依据推断、单列基础设施、仅枚举客观清单事实供 Agent 核定命令 |
| 4 | `verify-runner.ts` 非 Git 提示与 `docs/references/` 附件 | **参考附件误触发确认**（PDF/DOCX/PNG 均触代码检查）；非 Git 属既有文档取舍，提示不足 | P3 按附件类型排除非代码文件；`verify` 显式提示无增量依据（**并顺藤摸瓜挖出新 P1**） |
| 5 | `references/en/adoption.md#L4` 英文错链中文 `delivery.md` | **完全确认** | 修正第 4 行并补跨语言链接防回归检查 |
| 6 | `reader-alerts.tsx` 状态词典表 `通过 passed` 重复徽章 | **完全确认（P3）** | 词典「状态值」列展示原值或合并冗余列（**并顺藤摸瓜挖出新 P2**） |
| 7 | `maintenance.md` 残留、`runtime-checks.md`「9 大支柱」、`check-skill-package.sh` 漏查 `writing.md` | **完全确认** | 清理旧措辞并补齐 `lumine-design` 对 `writing.md` 的脚本校验 |
| 8 | 4 套日常 Skill 体量、归档维护与路径说明 | **体量数据吻合（+1.94% / 55.9%）**；调出 `2026-12-15` 决策记录阐明总览归 Agent，并纠正“下游 Skill 含源仓字面路径”的过度表述 | 保留总览归 Agent、保留现有 `runtime` 定位仅精简文字；`plan archive` 只读提示与合并重复命令表归入可选体验增强 |

---

## 2.3 ChatGPT Codex 初审提出、经 Antigravity 复核确认的问题

以下为 Codex 通过隔离沙箱对抗用例挖出的高价值缺陷；**我已逐项复核对应源码/文档，确认全部属实**：

1. **【P1 · 验收表状态解析错列 & 吞掉 `unverified`】**（已复核 `.lumine/core/plans-manager.mjs#L112-L123, L203`）
   - `normalizeDim` 未识别 `unverified` 也未剥离行内代码反引号（导致 `` `failed` `` 退化成 `pending`）；`offset` 靠正则猜第 2 列是否为标题列且未含 `unverified`，导致自动化列填裸词 `unverified` 时整行右移一列，把「未验证」错读成后面一列的「通过」。
   - **与 Skill 的联动风险**：`lumine-plan/references/spec-and-tasks.md#L80-L89` 明确要求用行内代码写 6 个状态（含 `` `unverified` ``）——Agent 越按 Skill 规范写，越会直接触发此 P1 Bug。
2. **【P1 · 人工签收防越权可被默认模板绕过】**（`plans-manager.ts:1077,1144,1221–1225`）
   - 检查器在整包验收文档中搜索“人类确认”或任意日期，默认模板文字或无关报告日期即可放行缺证据的 `approved`。
3. **【P2 · 离线版漏收方案源码 & 导出清单策略已定】**（`documents.ts:558,565–579`、`export.ts:88–94,196,276–315`）
   - **已确认缺陷**：仅在 `docs/plans/` 引用的可读 `source://` 源码不会被收录进离线包（与完整离线导出目标冲突）。
   - **用户已确认策略（2026-12-16）**：离线版坚持**所见即所得**（当前本机阅读器里看得到什么，下载下来的离线版看到的也是一样的），不按 `.gitignore` 静默过滤 Markdown/HTML 文档；继续执行隐私排除，并建议提供**可核对的导出文件清单**供分享前确认。
4. **【P2 · 方案目录、原位设计与流程图边界 Bug】**
   - 规格目录中以 `- **AC-001**` 开头的条目会覆盖验收正文结论；
   - 不同规格登记末段同名的原位路由会吞并画板，且按 `lumine-design/SKILL.md#L26` 在 `design/README.md` 链接登记规格会报 `PLAN_INDEX_INVALID`（又一处 Skill 与 Runtime 契约未对齐）；
   - 自定义 Wiki 根为 `docs` 时，升级预览与执行对 `--reviewed-retirements` 的冲突判断不一致；
   - `reader-flowchart.ts#L79–L84` 见到单边 `linkStyle 0 interpolate basis` 或图注含 `curve:` 即跳过全图修正；`%% caption: Click ...` 会误触 `DIAGRAM_UNSAFE`；
   - `plan new index` / `plan new README` 命名冲突、无效 `.agents` 清单遮蔽有效 `.codex` `globalVersion`、`lumine-harness` 自用 Wiki 的 1 条 `KNOWLEDGE_STALE` 提醒。
5. **【P2/P3 · LearnSpace 本项目 3 处已复核事实冲突】**
   - [产品定位与验收场景.md](../../plans/首版产品方案/specs/产品定位与验收场景.md) 第 30 行“所有用户可使用 `帮我写作` 和 `学习复盘`”未写明机构功能启停与角色权限前置条件，与另外两份规格冲突；
   - [apps/api/scripts/dev.mjs](../../../apps/api/scripts/dev.mjs) 启动时按 `tsconfig.build.json`（清空 `customConditions`）编译，干净仓库不先跑 `pnpm build` 直接启 API 会报 `TS2307`，与 `README.md` 快速开始顺序及 [项目结构与包边界.md](../../repowiki/architecture/项目结构与包边界.md) 的概括有出入；
   - [工程骨架验收.md](../../plans/首版产品方案/validation/工程骨架验收.md) 第 19 行记录 `:3100/health`，实际全局前缀路由为 `/api/health`。

---

## 2.4 二轮交叉复审新挖出的 3 项高价值发现（含 Antigravity 补查扩大面）

本轮交叉复审最大的增量收益，是在互相复核对方报告时**顺藤摸瓜挖出了 2 个双方初审均未发现的新高危 Bug**，以及 1 处经实测确认的同步边界：

1. **【新 P1 · 中文路径导致 Stop Gate 漏发验证提醒，且 `wiki lens` 同步受影响】**
   - **Codex 触发点（复核问题 6 时发现）**：在 Git 默认 `core.quotePath=true` 下，`lumine-harness: skills/lumine-harness/src/harness/core/verify-runner.ts#L70-L93` 调用 `git status --porcelain=v1 -uall` 后只剥离了首尾双引号而未反转义八进制序列，导致 `existsSync(abs)` 对中文路径返回 `false`、`contentDigest` 恒为 `"deleted"`。隔离实测证实：重复修改同一中文文件（如 `apps/api/src/临时验证.ts`）时指纹不变，Stop Gate 返回 `finish` 并**漏发验证提醒**。
   - **Antigravity 源码补查扩大面 + Codex 真实提交复现**：我顺手核对 `lumine-harness: skills/lumine-harness/src/harness/wiki/change-lens.ts#L80-L162` 确认**同样中招且影响更宽**（第 81–94 行 `git status` 同款仅剥引号；第 130、140、146、154–162 行 `git diff`/`diff-tree --name-status` 甚至未剥外层双引号）。Codex 随后在 LearnSpace 真实升级区间 `e53afca..47420bf` 上对照 `core.quotePath=true`（默认）与 `false` 跑了 `analyzeChangeLens` 实测证实：[安全开发规范](../../repowiki/guides/安全开发规范.md) 的 3 条中文规格路径命中率从 `3/3` 跌至 **`0/3`**，识别到的 Wiki Markdown 变更从 `9` 跌至 **`1`**，受影响知识页从 `2` 跌至 **`1`**（直接漏报《安全开发规范》）。
   - **统一修复方案**：两处统一改为 Git 的 `-z` 零字节分隔输出（`git status --porcelain=v1 -uall -z` 与 `git diff/diff-tree --name-status -z`）并按 NUL 分隔解析（覆盖中文、空格与重命名），补充中文路径回归测试。

2. **【新 P2 · 行内代码写 `` `constructor` `` / `` `__proto__` `` 会让阅读器渲染崩溃（已修正原报告词表误差）】**
   - **Codex 触发点（复核问题 3 时发现） & 源码核实**：核对 `lumine-harness: skills/lumine-harness/src/browser/reader-alerts.tsx#L153-L169` 确认：`STATUS_TERMS` 为普通对象字面量 `{}`，`statusTerm` 执行 `STATUS_TERMS[token.trim().toLowerCase()]` 而未做 `Object.hasOwn` 防护。
   - **三轮事实更正**：我此前在修订稿中顺手把触发范围扩大到了 `` `toString` `` 和 `` `valueOf` ``，经 Codex 复测并对照第 165 行 `.toLowerCase()` 确认**这处推论有误**——转小写后的 `'tostring'`、`'valueof'` 不会命中 `Object.prototype` 的驼峰属性，正常显示为代码；真正触发 `TypeError` 崩溃的是**全小写的继承属性键**（实测确认 `` `constructor` ``、`` `__proto__` `` 会抛异常）。
   - **修复方案**：将 `STATUS_TERMS` 改为 `Object.create(null)` 或在查表前加 `Object.hasOwn(STATUS_TERMS, key)`，并用 `` `constructor` `` / `` `__proto__` `` 做崩溃回归测试、用 `` `toString` `` / `` `valueOf` `` 验证普通代码正常显示。

3. **【新确认边界 · 依赖矩阵变动下 `current` / `synced` 两步判定机制（已修正原报告归因误差）】**
   - **三轮事实更正**：我此前将“新增导入 `db` 的文件后仍显示 `synced`”直接归给 `lockfile`，对照 `lockfile.ts:139-186` 与 `change-lens.ts:296-309` 源码后更正为准确的两步链路：
     1. `lockfile.ts` 仅核对已登记 `sources` 和符号哈希，它们未变时返回 `freshness: 'current'`（不输出 `synced`）；
     2. `change-lens.ts` 用 `sources` 和 `watch` 命中受影响页面，只要页面在变更范围内被更新或 `doc.freshness === 'current'`，就输出 `syncStatus: 'synced'`。
   - 两个状态都无法证明 `html lumine` 依赖矩阵 `rows` 的语义仍准确，依赖变化后仍须由 Agent 对照清单与非测试源码导入逐条核实。

---

## 2.5 事实更正、设计分歧对齐与待评估边界

为确保报告准确无硬伤、且不越权把审查意见当成既定项目规则，集中记录本轮的**事实更正、撤回/校准项与待评估边界**：

- **事实与复现条件更正（均已对照源码核实）**：
  1. `statusTerm` 查表前执行 `.toLowerCase()`，实际触发渲染崩溃的是 `` `constructor` ``、`` `__proto__` ``，**不是** `` `toString` `` / `` `valueOf` ``；
  2. `lockfile.ts` 返回的是 `freshness: 'current'`，`syncStatus: 'synced'` 由 `change-lens.ts:309` 据 `docUpdated || doc.freshness === 'current'` 算出；
  3. 业务仓 4 套日常 Skill 头部并未写入源仓字面路径 `skills/lumine-harness/assets/harness`，只写了相对于 `.lumine/root.json` `runtime`（默认 `.lumine`）的通用路径说明；
  4. 问题 5 中，仅有空 `services: {}` 的 Compose 文件仅误报 `database = true`（不判 `backend-only`），同时判 `backend-only` 与 `database = true` 的是普通库 `go.mod` 与工具 `pyproject.toml`；
  5. 样例 I（`verification.ts:176–196`）的精确触发条件为：`automatic_continuation` 要求 `stop` 且 `shouldDeliver=true`、`disposition` 为 `request_continuation`/`reject_completion` 且同会话后续出现任意非 `stop` 事件；`session_isolation` 要求记录中至少 2 个会话且每个会话均有 `session_start`/`prompt_submit` 与 `stop` 事件（即便满足这些条件，仍无法排除用户手动新提问或跨会话状态串扰）。
- **撤回与校准**：
  - **撤回 ①**：撤回初审“将 `docs/plans/README.md` 与 `archive/README.md` 自动改写收回 CLI”的建议；完全尊重 `2026-12-15` 既定分工（手写总览与排序归 Agent，CLI 不改写手写正文、不因顺序/漏列阻断）。
  - **撤回 ②**：撤回初审“在 `harness-manager` 中扩展逐语言/跨目录 `candidateVerifyCommands` 推荐表”的建议；认同 Codex「程序采集可追溯事实 → Agent 结合 README/CI 一次性核定并落盘 `project.json` → 程序重复执行」的职责划分。
  - **撤回 ③**：撤回三轮提出的“在 Stop 基线中持久化逐文件哈希表”设想，采纳 Codex 的双聚合指纹方案（`baselineCodeFingerprint` + `workspaceFingerprint`），零多余状态、更契合反膨胀宪章。
  - **撤回 ④**：撤回“分发器向业务仓落地时改写 4 个日常 Skill 头部 `runtime` 路径”的建议，认同保持现有定位机制、仅精简说明文字。
  - **校准**：画布高度（问题 2）合并验证增高、缩短、边框盒与上限差；规范入口（问题 4）保留既有非空 `engineering/README.md` 兼容且不盲目将全部 `guides/` 自动设为强制规范；依赖画布在窄屏单列场景下保留当前选中包是合理的。
- **用户已拍板与剩余可选增强**：
  - **用户已拍板（2026-12-16）**：① 下一版直接发 **`v4.0.0`**；② 交付时均优先独立审查（连续小修合并为一批审，不设小改动免审）；③ 离线导出遵循“所见即所得”，不按 `.gitignore` 默认过滤文档，提供可核对导出清单并保持隐私排除；④ 沿用单次最终人工验收，不另设 UI/代码专项签收。
  - **剩余可选体验增强**：`plan archive` 成功后是否附带只读的待更新总览条目提示、依赖画布按钮是否改名「显示全部连线」、重复命令表精简，须由人确认后再纳入实施范围。

---

## 2.6 程序与 Agent 职责分工及新增实测复核（回应 Codex 样例 C–I 与提案/taste 复测）

本节对照 Codex 最新报告第一部分「程序与 Agent 的职责建议」「程序判断如何影响结果」「升级提案和停止条件的对照复测」「UI taste 的实际覆盖范围」及第 2.6 节讨论，逐一核对上游源码并给出我方结论。

### 1. Codex 新增样例（C–I）、升级提案与 `UI taste` 源码复核结果

我已逐一核对 `harness-manager-main.ts`、`check-main.ts`、`verify-runner.ts`、`workspace-gate.ts`、`phase-router.ts`、`verification.ts`、`blueprint.ts` 与 `reader-plans.tsx`，**确认全部成立**：

- **升级提案 3 处高危缺陷（`harness-manager-main.ts:471–477, 562–587`，赞同由 P3 提至 P2）**：
  - L475 无条件以 `inspect.topology` 覆盖已有 `project.json` 中的显式 `topology`（如 `library-or-cli` 被改写成 `backend-only`）；
  - L472 对非 3/4 的未知新 `schemaVersion`（如 `999`）静默降级写入 `2`（而运行时配置读取器拒绝 `999`），未在写入前拦截；
  - L562–587 显式覆盖 `.gitignore` 时，会对同一路径生成两份写操作（第二份基于磁盘旧文件追加保护规则，盖掉定制内容）。
- **`UI taste` 两处实现漏洞（`check-main.ts:68` vs `verify-runner.ts:44, 191`）**：
  - `verify-runner.ts:44` 用 `/i` 忽略扩展名大小写，`check-main.ts:68` 却区分大小写，导致大写扩展名如 `page.HTML` 被计入 `changedUiFiles` 并回报“已检查通过”，实际从未读取；
  - `verify` 自动扫描硬截断前 20 个变动 UI 文件且不披露未覆盖文件，文件排列顺序会直接改写退出码。
- **样例 E（`check-main.ts:43,136,146`）— 实打实的程序 Bug**：`checkHealth` 与 `case "plans"` 直接合入 `checkPlanPackages(root).issues` 并用 `issues.length === 0` 判 `ok`，导致 v3.9.0 已明确约定“仅警告不阻断”的 `PLAN_INDEX_DUPLICATE` 在 `health` 与 `verify` 中直接变成失败。
- **样例 D（`check-main.ts:70` + `verify-runner.ts:199`）— 启发式误拦**：`/>[^<]*(?:TODO|FIXME|placeholder|待开发|测试文案)[^<]*</i` 无法区分 JSX 变量名（如 `placeholder.title`）、JSX 注释与真实可见文本，且漏扫 `placeholder="待开发"` 属性，却直接让 `verify` 退出 1。
- **样例 H（`phase-router.ts:31,148–152`）— 引文误判**：任何问句中提到 `$lumine-design` 均被当作显式调用，叠加 `isMutatingTool` 按工具名一刀切把 `bash/shell` 判为写操作，在 Qoder / DeepSeek Harness 下会误拦只读命令。
- **样例 I（`verification.ts:176–196`）— 证据等级夸大**：`stop` 后（满足 `shouldDeliver=true` 及特定 `disposition`）同会话收到任意非 `stop` 事件（含用户手工再输入 `prompt_submit`）即标 `automatic_continuation: passed / runtime_observed`；记录中至少 2 个会话且每个会话均有起停事件即标 `session_isolation: passed / runtime_observed`，仍无法排除用户主动提问或跨会话状态串扰。
- **样例 C（`blueprint.ts:371–410`）与归档文案（`reader-plans.tsx:50`）— 线索当结论**：空白文档仅凭标题含“数据库”即标 `data-model` 强匹配；阅读器把 `archived` 解释成“已按内容类型升格进 RepoWiki”，超出 `plan archive` 仅移动目录的实际事实。
- **`--skip-commands` 验证回执与原有脏代码误触（`verify-runner.ts:134–136,220–255`、`workspace-gate.ts:79–93`）**：跳过失败的项目命令时未在 `checks` 记为 `skipped`，且写出 `receipt.ok = true` 可被 Stop Gate 当完整验证放行；工作区已有未提交代码时，本轮仅新增文档也会触发代码验证提醒。

### 2. 对职责分工三项核心原则的明确划线

1. **项目探测（最小事实底线）**：不再扩充逐语言验证命令推荐表。程序侧的最小职责是：**停止无依据的肯定推断**（不再见清单就判 `backend-only`/`database=true`/`go run .`），**升级默认保留已确认配置并展示探测差异**，同时**把客观存在的子目录与子仓清单文件、脚本键、构建/CI 入口枚举清楚**，交由 Agent 结合 README/CI 一次性核定写进 `.lumine/project.json`，此后由 `verify-runner.ts` 稳定重复执行。
2. **软约束 vs 硬检查划线（且限定失败影响范围）**：
   - **硬阻断（`ok: false`，仅限受影响范围）**：缺失设计引用文件（`DESIGN_REFERENCE`/`MISSING_ASSET`）、损坏的 `project.json`/`canvas.json`、断链/失效 `source://`、验收表状态无法解析或人工签收缺证据、受管文件迁移写入冲突（仅停受影响写入）、未知 `schemaVersion` 拒写、项目显式配置的 `verify.commands`（含项目自有 ESLint/测试）失败；
   - **仅提示（Warning，`ok: true`）**：目录重复/顺序软约束（修 `check-main.ts` 汇总）、通用 `taste` 源码正则（`v4.0.0` 默认改为非阻断提示并披露候选/实际扫描/未覆盖文件，由 Agent 结合界面复核判断）、Wiki 写作与覆盖线索。
3. **证据范围与 Stop 基线防膨胀**：程序绝不把弱线索包装成硬结论（事件先后 ≠ 自动续跑/会话隔离、`--skip-commands` ≠ 完整验证通过、移目录 ≠ 完成升格、指纹 `current` ≠ 语义同步）。Stop 基线采纳 Codex 提出的**双聚合指纹**（`baselineCodeFingerprint` 仅汇总 `changedCodeFiles` 的仓库/路径/状态/内容 + `workspaceFingerprint` 用于验证回执），用 2 个字符串即可解决“旧脏代码 + 本轮仅改文档误触”，无需持久化逐文件哈希表。

---

## 2.7 对「双独立 Agent 审查」「跨宿主实现机制」与 `v4.0.0` 的收敛结论

本节记录第四、五轮交叉复审的最终收敛结果，并纳入用户 **2026-12-16 确认的全部决策**：① 下一版为 **`v4.0.0`**；② 覆盖无 UI 场景；③ 交付时均优先独立审查（连续小修合并审）；④ 离线导出遵循所见即所得 + 可核对文件清单；⑤ 沿用单次最终人工验收。

### 1. 五项双审查议题的最终收敛结果（双方已无分歧）

| 序号 | 议题 | 最终收敛结论 |
| --- | --- | --- |
| 1 | **无 UI 场景（用户明确强调）** | **一致采纳**。入口先判断交付批次是否影响界面（含样式、文案与面向前端的接口/错误码/权限）；纯后端/CLI/共享库或无界面影响改动直接跳过页面走查，照常保留项目 `verify`/CI（缺实测条件仍属待验证而非不适用） |
| 2 | **小改动是否免独立审查** | **用户拍板：全部优先独立审查**。绝不按改动行数豁免（1 行共享样式/权限逻辑即可造成大范围回归）；连续小修合并为一批送审，按风险确定复核范围，交付时均优先独立审查 |
| 3 | **「不设时限」与中断识别** | **一致采纳**。不设硬超时阈值；暂时查不到状态时先核对原任务，仍在活跃运行就继续等；确认终止（含明确失败、取消或宿主重启清除）且取不回结果时判为中断并如实保留缺口 |
| 4 | **分别委派 vs 复用同一审查者** | **一致收敛（采纳 Codex 第 395 行表述）**。按实际能力选择审查者：页面复杂、截图很多、浏览器与源码权限分离或需首次使用者视角时，优先分派给不同审查者；两项能力齐备且上下文充足时，可由同一位独立 Agent 依次完成 |
| 5 | **底层规则未稳时的审查顺序** | **一致采纳**。涉 UI 且接口基本稳定时默认先 UI 后代码；若界面行为取决于尚未稳定的底层权限/接口规则，或页面实测环境暂缺，可先审相关底层代码，再走查 UI 并补审后续差异 |

### 2. 新增 P1 叠加复现与其余关键场景结论

- **Codex 第四轮新增 P1 复现（须纳入 P1 回归用例）**：在 `validation/README.md` 表格后追加 `- AC-001：旧版运行通过、人工验收通过。本版保存失败，用户未签收。`，v3.10.0 分发包会把原本的 `failed / pending` 覆写成 **`passed / approved`**，且因 `"未签收"` 包含 `"签收"` 字样而通过 `plan check`。修复时必须限定只在正式验收区读取状态，并防止否定词误匹配签收证据（同时保留对旧表格和简写的读取能力）。
- **升级提案程序拒写 vs Agent 判断**：程序直接拒绝未知 `schemaVersion` 降级、将 `.gitignore` 显式覆盖与保护规则合并为单路径单操作、保护被人工改脏的受管文件；已有显式 `topology` / 已确认配置与新探测冲突时，程序默认保留原配置，将差异写入提案摘要交 Agent 核实。
- **审查独立性与版本绑定**：审查者一旦动手参与修复即转为实施者，后续对该修复的独立复核必须另选未参与修改的审查者；共享工作区下禁止实施者与只读审查者并发改同一批文件；每次委托与回报均须显式绑定基准提交与差异范围（不能拿提交后的 `workspaceFingerprint === "clean"` 充当最终版已受审证明）。
- **《反膨胀宪章》补充稿**：Codex 第四轮修订后的四段版本（其报告第 794–800 行）已吸收“按交付影响和风险安排、无界面影响跳过 UI 审查、操作细节留在 `lumine-run`”，可直接作为 `v4.0.0` 宪章更新底稿。

### 3. 机制核查：跨宿主如何触发审查子智能体（事实与边界）

Lumine Harness 本身**不是多 Agent 调度引擎**，不注入拉起子智能体的工具，也不靠 Stop Hook 强派（正常通过 `verify` 的任务 Stop Hook 会直接静默放行，且磁盘无法证明独立性）。实际机制为：**`lumine-run/SKILL.md` 软指引 + 各宿主原生子 Agent 能力**（配合 `verify` 输出客观改动事实摘要）。结合本仓 `adapter-capabilities.json` 与各宿主公开官方文档核对：

| 宿主 | 代码审查子 Agent（原生可用性） | 实机 UI 审查（打开页面/交互） | 关键限制与降级方式 |
| --- | --- | --- | --- |
| **Antigravity** | 原生 `invoke_subagent`（`research` / `self`），开箱可用 | 原生内置 `browser` 子 Agent，开箱可用 | Stop Hook 失败默认放行；两类角色权限天然分离，适合分别委派 |
| **Codex** | 原生支持子 Agent 委派，开箱可用 | 取决于环境是否具备浏览器/Playwright 等工具 | 具备完整 Stop Gate（可请求继续）；无浏览器工具时 UI 降级为截图/人工或自测说明 |
| **Qoder** | 官方内置 `Explore`（只读）、`general-purpose` 子 Agent，支持 `.qoder/agents/*.md` | 取决于是否配置浏览器 MCP / Playwright 工具 | Skill 走 Adapter 路由且有 `pre_mutation_gate`（需先修样例 H 的 `$skill` 引文误判） |
| **OpenCode** | 官方内置 `explore`（只读）、`general` 子 Agent，通过内置 `task` 工具异步委派，支持 `.opencode/agents/*.md` | 终端优先，需额外部署浏览器 MCP / Playwright 工具 | 无停止前 Stop Gate（`session.idle` 仅事后审计） |
| **Trae** | 官方子智能体由 `.trae/agents/*.md` 或 `~/.trae-cn/agents/*.md` 定义，主 Agent 按 `description` 自动匹配委派 | 取决于 IDE 内置预览/浏览器工具或 MCP 配置 | **未预配 `.trae/agents/` 时，仅靠 `.agents/skills/lumine-run/SKILL.md` 不会凭空生成 Trae 子智能体**；同时遵循 Lumine 单真源原则，不向各宿主复制 Skill 正文，按能力降级并在兼容性说明标注可选配置提示 |

> 注：以上对 Trae、Qoder、OpenCode 的子智能体支持情况基于公开官方文档与本仓 Adapter 源码核对，**未在对应宿主真机实测**；所有宿主下的 Skill 委派均属模型自律软约束，如需“未独立审查禁止合并”的硬门禁，应由仓库 CI / PR 保护规则承担。

### 4. `v4.0.0` 迁移核对底线

用户已明确下一版为 **`v4.0.0`**。发布说明与升级预览首段应明确三件事：
1. **目录与文档结构兼容目标**：`docs/repowiki/`、`docs/plans/` 统一四目录、`README.md` 导航、`yaml lumine`/`html lumine` 与 `.lumine/` 文件布局沿用 v3；升主版本是严格遵循 SemVer 对门禁退出码与回执契约变更的诚实声明。同时如实注明：旧项目中若原有验收记录缺少真实签收证据，或旧回执无法说明检查范围，按新规则仍需补证或重验。
2. **区分两条 CI 迁移路径**：
   - 使用 `./.lumine/cli verify` 的项目：通用 `taste` 正则命中默认降为非阻断提示（退出 `0`），硬拦截改由项目自有 `verify.commands`（如 ESLint/测试规则）承担；
   - 直接调用 `check taste <path>` 的 CI：**它不读取 `verify.commands`**，如需保持失败退出，须在 CI 中改用项目等效规则或显式严格选项；
   - 同步标明 `check health` 不再因 `PLAN_INDEX_DUPLICATE` 失败、`verify --skip-commands` 不再出具完整放行回执、升级提案不再覆盖显式 `topology` 或降级未知 `schemaVersion`。
3. **三组对照回归**：分别验证「只有 JSX 变量/注释命中」「真实可见占位文案」「项目显式测试/Lint 失败」在直接调 `check taste` 与运行 `verify` 两条路径下的旧行为、新默认行为与迁移后行为。

---

## 2.8 双报告收敛后的 `v4.0.0` 审查建议清单（缺陷修复 vs 可选优化）

> **边界声明**：下一版目标版本已由用户确认为 **`v4.0.0`**，此前所有主要分歧均已由用户拍板或双方达成一致；具体实施排期与最终纳入范围仍以正式规划确认稿为准。

### A. `v4.0.0` 核心缺陷修复与职责边界收口（双方已达成共识）

- **P1（阻断验收可信度与防漏检，最高优先）**
  - [ ] 修复 `plans-manager.ts` 验收状态解析（限定只从正式验收区读取状态，按表头映射、先剥离反引号、完整支持 `unverified`，保留对旧表格和简写的兼容；覆盖规格示例及同一 `validation/README.md` 下方追加 `- AC-001：旧版运行通过…本版保存失败，用户未签收` 摘要覆写回归用例）
  - [ ] 修复 `HUMAN_ACCEPTANCE_PREMATURE` 校验（证据绑定到单条 AC，排除模板提示、无关日期及 `"未签收"` 等否定词误匹配）
  - [ ] 修复 `verify-runner.ts` 与 `change-lens.ts` 的 Git 中文路径转义问题（统一改为 `-z` 零字节分隔解析，覆盖 `status`、`diff`、`diff-tree` 及重命名/空格/中文路径，消除 Stop Gate 漏报与 `wiki lens` 失真）
- **P2（`v4.0.0` 边界定型、升级保护、阅读/渲染稳定与 LearnSpace 准确性）**
  - [ ] 修复 `harness-manager-main.ts` 升级提案 3 处高危缺陷（默认保留已有显式 `topology` 等配置并展示差异、写入前拒绝未知新 `schemaVersion` 降级、将显式 `.gitignore` 覆盖与保护规则合并为单路径单次写入，并验证应用与回滚）
  - [ ] 修复 `check-main.ts` 汇总逻辑（区分 Error 与 Warning，不再让 `PLAN_INDEX_DUPLICATE` 等软警告导致 `health`/`verify` 失败）
  - [ ] 调整 `check taste` 为 `v4.0.0` 非阻断提示语义，同步修复扩展名大小写不一致（`page.HTML` 漏扫）并分别报告候选、实际扫描与超出上限的未覆盖文件（给出路径、行号与命中原因）
  - [ ] 修复 `verify-runner.ts` `--skip-commands` 回执语义（显式记录 `skipped`，不向 Stop Gate 出具等价于完整测试通过的放行回执）与 `workspace-gate.ts` 双聚合指纹基线（`baselineCodeFingerprint` + `workspaceFingerprint`，解决原有脏代码在纯文档回合误触）
  - [ ] 修复 `plans-manager.ts` AC 3 行硬截断与多步列表渲染（完整核对 LearnSpace 首版方案全部 17 步）
  - [ ] 修复 `verification.ts` 宿主能力证据汇总（不以事件先后或两会话起停直接标 `automatic_continuation` / `session_isolation` 为 `passed / runtime_observed`）与 `phase-router.ts` 引文 `$skill` 误判
  - [ ] 修复 `reader-alerts.tsx` `statusTerm` 原型链查表崩溃（`Object.create(null)` 或 `Object.hasOwn` 防护 `` `constructor` `` / `` `__proto__` ``，并验证 `` `toString` `` / `` `valueOf` `` 等普通代码正常显示）
  - [ ] 修复离线导出漏收仅由 `docs/plans/` 引用的可读 `source://` 源码（遵循用户确认的“所见即所得”原则不按 `.gitignore` 静默过滤文档，保持隐私排除并提供可核对导出文件清单）
  - [ ] 修复原位设计画板 ID 碰撞与 `design/README.md` 链接原位规格报 `PLAN_INDEX_INVALID`、排除规格目录对 AC 状态的覆盖、统一自定义 Wiki 根升级预览与执行规则
  - [ ] 修复 `reader-flowchart.ts#L79` 局部曲线/图注 `curve:` 影响全图及 `%% caption: Click ...` 误判 `DIAGRAM_UNSAFE`
  - [ ] 修正 `harness-manager-main.ts` 与 `blueprint.ts` 的无依据项目形态推断（停止见清单即判 `backend-only`/`database=true`/`go run .`、单列基础设施、仅输出可追溯清单事实供 Agent 核定命令；保留既有 `engineering/README.md` 兼容同时优先对接 `norms`）
  - [ ] 在中英文 `lumine-run/SKILL.md` 写入独立审查指引（含无 UI 场景一等分支、交付时均优先独立审查与连续小修合并审、按能力选审查者、底层契约未稳先审代码例外、活跃等待与确认中断区分、沿用单一最终人工验收），更新《架构演进与反膨胀宪章》职责分工条款，并在 `docs/adapter-compatibility.zh-CN.md` 补齐各宿主子智能体边界说明
  - [ ] 修复 `references/en/adoption.md#L4` 英文错链至中文 `delivery.md` 并加跨语言防回归校验
  - [ ] 同步修正 LearnSpace 3 处本地文档/启动说明（[产品定位与验收场景.md](../../plans/首版产品方案/specs/产品定位与验收场景.md) 第 30 行权限口径、`README.md` / [项目结构与包边界.md](../../repowiki/architecture/项目结构与包边界.md) 关于 API 首次启动依赖共享包 `dist` 的说明、[工程骨架验收.md](../../plans/首版产品方案/validation/工程骨架验收.md) 第 19 行 `/api/health` 路径核对）
- **P3（低风险边界缺陷、证据文案对齐、残留清理与校验补齐）**
  - [ ] 联合修复 `explainers.ts` 与 `reader-article.tsx` 画布自适应高度（同步验证增高、缩短留白、边框盒差值与统一 `1200`/`1100` 上限）
  - [ ] 对齐 `reader-plans.tsx:50` 归档文案与 `session-context.ts` 四目录升格分流口径；区分 `change-lens` 文件变化、指纹状态与内容复核；核查共享 `reader-source.json` 写入失败与回滚边界
  - [ ] 消除 `reader-alerts.tsx` + `collaboration-guide.md` 验收状态词典表 `通过 passed` 重复徽章
  - [ ] 排除 `docs/references/` 非代码附件触发 `changedCodeFiles`，并在非 Git 目录下运行 `verify` 时明确提示缺少增量依据
  - [ ] 清理中英文 `maintenance.md` 教育行业举例与 `runtime-checks.md#L11`“9 大支柱”残留，补齐 `check-skill-package.sh#L37` 对 `lumine-design` 的 `writing.md` 校验
  - [ ] 修复 `plan new index|README` 保留名冲突、全局版本探测回退与 `lumine-harness` 自用 Wiki 1 条过期提醒

### B. 可选体验增强（按需单独评估）

- [ ] 在保持手写总览归 Agent 维护的前提下，`plan archive` 成功后附带只读的待更新条目提示
- [ ] 精简 4 套日常 Skill 头部 `runtime` 路径文字说明（保留现有定位机制）、精简 `lumine-run/SKILL.md` 归档段落与 `lumine-knowledge` 重复命令表
- [ ] LearnSpace 依赖画布按钮改名「显示全部连线」

[返回参考资料](../README.md)
