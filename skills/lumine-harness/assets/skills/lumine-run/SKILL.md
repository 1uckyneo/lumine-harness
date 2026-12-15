---
name: lumine-run
description: 按已确认方案（docs/plans/ 的 specs/ 与 tasks/）或明确的小范围授权执行代码实施、修复、诊断与分层验收，使用客观验证命令 ./.lumine/cli verify 与变更透视 ./.lumine/cli wiki lens 确保结果可核实、知识不漂移。
---

# lumine-run：无状态实施、诊断与分层验收

## 核心原则

- **客观实证优先**：不使用任何人工仪式状态行；Hook 门禁直接依据真实工作区改动与 `./.lumine/cli verify` 验证回执判断是否可以结束。
- **范围边界**：在已确认的 `docs/plans/<方案名称>/`（`specs/` 与 `tasks/`）或明确的小范围修复授权内推进；发现超范围风险或设计冲突时先向人类说明。
- **只读诊断绝不改代码**：当用户仅要求排查、分析、审计或问答时，保持工作区干净，直接给出基于源码与日志的结论。

## 标准实施步骤

1. **按需读现状、规范与设计产物**：先读根 `AGENTS.md` 路由命中的适用工程规范与 `docs/repowiki/` 文档，或直接读源码核实符号与接口契约。若 `specs/` 指向 `design/open-artifacts/<名称>/`（[Open Artifacts](https://github.com/openartifactsai/open-artifacts) 设计工程）且当前环境未安装 Open Artifacts，**绝不阻塞或要求安装，也不预设旧版固定文件名或 schema**：先以 `specs/` 已确认规则为契约真源，再直接列出并读取该目录下实际可读的文本、标记、样式或导出文件以还原文案、结构与状态；仅在用户明确要求实时修改该 Open Artifacts 产物本身时，查阅官方仓库 `https://github.com/openartifactsai/open-artifacts` 最新文档核对当前宿主兼容方式。
2. **分阶段实现并同步 `tasks/<任务名>.md` 与方案状态**：开工时将主规格 `specs/README.md` 的 Frontmatter `status:` 更新为 `in-progress`；按已确认 `tasks/<任务名>.md` 中的 `[NEW]` / `[MODIFY]` / `[DELETE]` 蓝图与 `- [ ]` 复选框推进编码与自动化测试，完成后及时勾选 `- [x]`（并按需更新 `tasks/README.md` 批次状态）。若需启动本地业务服务做实机/浏览器验证且项目已安装 `.agents/skills/dev-servers/SKILL.md`，优先通过该项目 Skill 启停，避免裸起孤儿进程或冲突端口。
3. **运行一键客观验收**：
   ```bash
   ./.lumine/cli verify
   ```
   自动执行项目健康检查、RepoWiki 链接与符号锚点校验、`docs/plans/` 方案包检查（含人工验收防越权检查）、脏 UI 文件 `check taste` 以及 `.lumine/project.json` 配置的 `verify.commands`，并写入绑定当前工作区指纹的验证回执（`.lumine/local/verify-receipt.json`）。
4. **变更透视与知识同步**：
   ```bash
   ./.lumine/cli wiki lens --range working
   ```
   查看本次改动命中的源码符号与受影响的 `docs/repowiki/` 页面，同步更新过时叙述后运行 `./.lumine/cli wiki sync --all` 刷新 `.lumine/wiki.lock.json`，再重跑 `./.lumine/cli verify`。
5. **分层验收回写（如有 `docs/plans/<方案名称>/`）**：
   自动化、实机与知识同步全部通过后，可将主规格 `specs/README.md` 的 `status:` 更新为 `verified`；在 `docs/plans/<方案名称>/validation/README.md`（及按需新增的 `validation/*.md`）记录分层验收状态，实机截图（`.png/.webp`）或结构化证据（`.json/.txt/.log`）直接保存在 `docs/plans/<方案名称>/validation/` 下：
   - **自动化测试（Automated）**：以 `./.lumine/cli verify` 与真实测试输出为准。
   - **运行/实机（Runtime）**：真实页面、CLI 或终端运行与截图证据；不适用标 `na`。
   - **知识同步（Knowledge）**：受影响的 `docs/repowiki/` 页面是否已核实并同步（含结构复核结论）。
   - **人工验收（Human）**：**严禁 AI 代填 `approved`**；必须保持 `pending` 等待人类确认签收。
   - 交付前核对 `tasks/README.md`、`validation/README.md` 及已有设计产物的 `design/README.md`，补齐遗漏的链接。更新进度与证据时保留目录顺序。
6. **按内容类型升格、结构复核与整包归档（交付确认后）**：
   人类确认交付后，先按内容类型将长期文档升格到 `docs/repowiki/{features,architecture,decisions,guides}/` 并完成 RepoWiki 结构复核（结合 `wiki lens` 未覆盖模块信号与 `wiki audit` 过宽文档提示判断是否增删拆合改名），再执行 `./.lumine/cli plan archive <方案名称>` 将方案包整包归档至 `docs/plans/archive/`。
   - 归档命令不改写总览。失败时保留原条目。成功后创建或更新 `docs/plans/archive/README.md`，新建时用 `# 归档方案`。将方案从 `docs/plans/README.md` 的 `## 方案目录` 移到归档总览的同名小节，只登记一次。修复两份总览中的相关链接，保留项目自定的标题、说明和其他条目的顺序。
   - 在进行中总览的目录小节外保留 `[归档方案](./archive/README.md)` 链接。最后一个方案归档后，仍保留进行中总览并注明当前无进行中方案。
