# 项目资料导航

本项目只保留两类高价值文档目录，配合 **Lumine 阅读器**（`./.lumine/cli wiki reader start`）服务人类理解、开工前把关与改动后验收：

- **[项目知识（RepoWiki）](<{{wiki_docs_entry}}>)**（`docs/repowiki/`）：100% 纯 Markdown 的项目现状长期真源。覆盖系统全景、已交付功能（`features/`）、系统架构（`architecture/`）、长期决定（`decisions/`）与开发运行手册（`guides/`），支持行内 `source://path#symbol` 源码定位、离线 Mermaid 图解、`yaml lumine` 结构化视图与默认展开的 `html lumine` 交互画布。
- **方案与计划包（`docs/plans/`）**：开工前审阅与施工期间追踪空间（明确小修与纯问答直接处理，不建方案包）。
  - `docs/plans/<方案名称>/`：统一四目录方案包（`specs/` 规格、`[design/]` 离线多板 HTML 原型或 Open Artifacts 设计工程、`tasks/` 分阶段任务蓝图、`[validation/]` 分层验收记录与实机截图/证据）。
  - `docs/plans/archive/`：已完成且功能已升格进 `docs/repowiki/features/` 的历史方案包归档。

## 常用阅读器与验收命令

```bash
./.lumine/cli wiki reader start    # 启动 Lumine 阅读器（支持 status | restart | stop）
./.lumine/cli wiki lens            # 查看当前改动影响哪些源码符号与 RepoWiki 页面
./.lumine/cli plan list            # 查看当前进行中的方案与计划包
./.lumine/cli verify               # 一键执行项目健康、RepoWiki 校验、方案包检查、UI taste 与配置验证命令
```
