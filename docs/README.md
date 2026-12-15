# 文档导航与维护约定

从下表进入项目知识和方案。运行 `./.lumine/cli wiki reader start` 可在 Lumine 阅读器中查看方案详情、设计预览和变更透视。源码仓库协作约定见 [AGENTS.md](../AGENTS.md)。

## 资料导航与职责

| 资料 | 默认位置 | 正文职责 |
| --- | --- | --- |
| 日常协作上手 | [Lumine 协作开发指南](repowiki/guides/Lumine协作开发指南.md) | 改造后的项目怎么在 Agent 里自然对话使用：3 类需求起手式、单对话自动选 Skill、弹性把关、小修与换会话接续。 |
| RepoWiki 总览 | [知识入口](repowiki/README.md) | 100% 纯 Markdown、符号锚定的系统现状真源：上手指南、已交付功能（`features/`）、系统架构、门禁机制与反膨胀宪章；指纹保存在 `.lumine/wiki.lock.json`，导航编排在 `.lumine/wiki-navigation.json`。 |
| 演进宪章（必读规范） | [架构演进与反膨胀宪章](repowiki/guides/架构演进与反膨胀宪章.md) | 沉淀 8 大历史反模式、6 条 v3 核心机制、6 条 HTML 表现力底线与 `AGENTS.md` 地图原则，修改 Core/Skill/阅读器前必读。 |
| 方案与计划 | [进行中](plans/README.md) / [已归档](plans/archive/README.md) | 从分组总览进入具体方案，按规格、设计、任务与验收查看详情。小范围修复可直接处理。 |
| 宿主兼容性 | [adapter-compatibility.zh-CN.md](adapter-compatibility.zh-CN.md) / [adapter-compatibility.md](adapter-compatibility.md) | 6 大宿主协议边界、配置开关、被动观察证据与限制说明。 |

## 常用阅读器与验证命令

```bash
./.lumine/cli wiki reader start    # 启动 Lumine 阅读器（支持 status | restart | stop）
./.lumine/cli wiki serve           # 前台模式启动 Lumine 阅读器
./.lumine/cli wiki lens            # 查看当前改动命中的源码符号与受影响 RepoWiki 页面
./.lumine/cli wiki audit           # 9 大知识支柱覆盖与中文命名/微观结构/锚点/构图审计
./.lumine/cli plan list            # 查看 docs/plans/ 下的方案包
./.lumine/cli verify               # 一键执行项目健康、RepoWiki、方案包、UI taste 与配置命令验证
```

## 工作方式入口

- 需求澄清、方案规格与任务蓝图：[lumine-plan](../skills/lumine-harness/assets/skills/lumine-plan/SKILL.md) / [阶段交接](../skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md)
- 多形态界面设计：[lumine-design](../skills/lumine-harness/assets/skills/lumine-design/SKILL.md)
- 无状态实施与分层验收：[lumine-run](../skills/lumine-harness/assets/skills/lumine-run/SKILL.md)
- RepoWiki 与 Lumine 阅读器：[lumine-knowledge](../skills/lumine-harness/assets/skills/lumine-knowledge/SKILL.md)
