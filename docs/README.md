# 文档导航与维护约定

从下表进入项目知识和方案。运行 `./.lumine/cli wiki reader start` 可在 Lumine 阅读器中查看方案详情、设计预览和变更透视。源码仓库协作约定见 [AGENTS.md](../AGENTS.md)。

## 资料导航与职责

| 资料 | 默认位置 | 正文职责 |
| --- | --- | --- |
| 日常协作 | [Lumine 协作指南](repowiki/guides/Lumine协作开发指南.md) | 从零规划产品或接手已有代码。了解四个项目 Skill 的分工，按需查阅规格、原型、任务和验收记录。 |
| RepoWiki 总览 | [知识入口](repowiki/README.md) | 查找产品功能、技术栈、系统架构、工程约定和使用指南。 |
| 参考资料 | [资料目录](references/README.md) | 查阅升级审查时的讨论和依据。当前规则以项目约定和现行文档为准。 |
| 演进宪章（必读规范） | [架构演进与反膨胀宪章](repowiki/guides/架构演进与反膨胀宪章.md) | 修改 Core、Skill 或阅读器前，先核对新增机制的成本和必须保留的能力。 |
| 项目方案 | [进行中](plans/README.md) / [已归档](plans/archive/README.md) | 从分组总览进入具体方案，按规格、设计、任务与验收查看详情。小范围修复可直接处理。 |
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

- 讨论需求、修订规格与拆解任务：[lumine-plan](../skills/lumine-harness/assets/skills/lumine-plan/SKILL.md.template) / [多轮讨论](../skills/lumine-harness/assets/skills/lumine-plan/references/grill.md) / [阶段交接](../skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md)
- 多形态界面设计：[lumine-design](../skills/lumine-harness/assets/skills/lumine-design/SKILL.md.template)
- 无状态实施与分层验收：[lumine-run](../skills/lumine-harness/assets/skills/lumine-run/SKILL.md.template)
- RepoWiki 与 Lumine 阅读器：[lumine-knowledge](../skills/lumine-harness/assets/skills/lumine-knowledge/SKILL.md.template)
