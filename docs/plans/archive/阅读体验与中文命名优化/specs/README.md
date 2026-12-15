# 阅读体验与中文命名优化（总览）

本方案包升级 **Lumine Harness v3.6.0** 的阅读器体验、图解渲染质量与中文文档命名规范，保持零配置破坏、不膨胀 Core。

## 规格目录

| 规格文档 | 核心范围 |
| --- | --- |
| [阅读体验与中文命名优化](阅读体验与中文命名优化.md) | 图解 dagre 替换 ELK、阅读器滚动/布局/本地化修复、视口切换清理、中文命名规范与 `DOC_NAME_AWKWARD` 审计提醒及 AC-1…AC-6 |

## 全局非目标

- 不改动 `.lumine/project.json`、`docs/plans/` 四目录与 `.lumine/wiki-navigation.json` 结构契约。
- 不新增暗色主题、新 `lumine-view` 块类型或额外配置项/台账。
- 不处理 React effect 取消重发引起的初始 `/api/document` `ERR_ABORTED`（对用户不可见）。

## 关联产物

- **分阶段任务蓝图**：[tasks/README.md](../tasks/README.md)
- **分层验收记录**：[validation/README.md](../validation/README.md)（人工验收：`pending`）
