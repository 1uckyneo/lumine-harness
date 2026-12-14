---
name: lumine-knowledge
description: 构建与维护面向人类深度理解的 RepoWiki（docs/repowiki/），执行变更透视（wiki lens）与质量审计（wiki audit），以及启停、重启、查看和离线导出 Lumine 阅读器（别名：卢米安阅读器 / Lumine 项目阅读器 / Lumine 项目知识阅读器 / RepoWiki 阅读器）。严禁因业务项目自身的泛化“知识库”“知识库阅读器”等词误触发。
---

# lumine-knowledge：RepoWiki 与 Lumine 阅读器

## 触发边界与防冲突规则（必读）

- **启动 / 停止 / 重启 / 查看阅读器**：仅当用户显式指明 **`Lumine 阅读器`**、**`卢米安阅读器`**、**`Lumine 项目阅读器`**、**`Lumine 项目知识阅读器`**、**`RepoWiki 阅读器`** 或 **`Lumine Reader`** 时，调用受控生命周期命令 `./.lumine/cli wiki reader <start|stop|restart|status>`。
- 用户说“**导出离线版 Lumine 阅读器**”或“**导出离线版 RepoWiki 阅读器**”（名称不区分大小写）时，直接运行 `./.lumine/cli wiki export --offline --out "<新目录>"`，无需启动服务。用户未指定位置时，在下载目录下用项目名命名文件夹，重名时追加序号。不要预建或覆盖目录。成功后核实并返回 `index.html` 链接，提醒用户双击打开，复制时保留整个文件夹。
- **严禁误抢占业务词**：泛化的“知识库”“知识库阅读器”“打开知识库”“知识卡片”在教育、学习或内容类项目中极可能指代**业务产品自身的功能模块**；遇到此类无命名空间表述时，**不得**擅自启动或导出 Lumine 阅读器，应结合上下文判断或先向用户确认。

## 目录结构与 `zh-CN` 命名规范

- **`docs/repowiki/` 保持 100% 纯净 Markdown**（仅放 `.md`）：
  - `README.md`：项目总览、系统上下文图与阅读地图。
  - `features/`：已交付并升格的长期产品功能说明与业务规则。
  - `architecture/`：活现状系统、工程与技术架构（模块边界、数据流、文件/任务管道、状态机及本模块内局部取舍），随功能落地持续新增或扩展。
  - `decisions/`：跨模块、长期约束、选型类或反直觉的全局决策依据（ADR）与已知限制，双向链接到对应 `architecture/` 文档，不在这里写架构机制（小型仓库允许将少量 ADR 就近放进对应 `architecture/` 页）。
  - `guides/`：开发上手、构建测试、排障手册与 AGENTS 授权工程规范（4 个分类子目录名固定使用小写英文）。
- **正文文件名跟随项目语言**：当项目 `locale: zh-CN` 时，新建 `.md` 文件名默认使用简洁简体中文（如 `architecture/系统架构与模块边界.md`、`decisions/数据库选型.md`、`guides/本地开发指南.md`），仅保留 `README.md` 与必要技术专有名词。
- **状态与配置外置**：所有文件与符号级指纹统一保存在 `.lumine/wiki.lock.json`，可选导航编排保存在 `.lumine/wiki-navigation.json`。

## 高表现力写作与离线 Mermaid 图解

1. **极简 Frontmatter + 行内符号锚点**：每篇 `.md` 只保留 `id`、`title`、`summary`、`question`、`pillars` 等极简头信息，**严禁文末机器元数据块**；行内用 `[handleLogin](source://src/auth/login.ts#handleLogin)` 直达真实代码符号。
2. **Mermaid 架构图 5 条构图铁律**（Lumine 阅读器内置离线 **Mermaid dagre 层次布局与圆滑曲线**，详规见 [建库与构图规范](references/建库与构图规范.md)）：
   - 按层级/边界使用 `subgraph` 分层，不把 8 个以上节点平铺顶层；
   - 剪除冗余传递边；单图 ≤ 12 节点；节点标签 ≤ 2 行且简短（≤ 42 字符）；实线 `-->` 主流向、虚线 `-.->` 辅助/异步关系。
3. **默认展开的交互式画布（```` ```lumine-html ````）与 `lumine-view`**：无需注册表，自动注入离线 `LUMINE_CANVAS_UI_CSS` 样式 Token 与原子组件类，支持图步联动（弹窗高亮步骤）、`codemap`、`decision`、`tabs`、`metrics`、`comparison`、`callout`（细则见 [阅读表达](references/阅读表达.md)）。
4. **纯 Markdown 5 色语义提示块**：使用 `> [!NOTE]` / `> [!TIP]` / `> [!IMPORTANT]` / `> [!WARNING]` / `> [!CAUTION]`，严禁手写内联 `<div style="...">`。

## 常用维护与阅读器命令

```bash
./.lumine/cli wiki reader start [--port 4318]   # 后台启动或复用 Lumine 阅读器（避让端口冲突）
./.lumine/cli wiki reader status                # 查看 Lumine 阅读器运行状态与地址
./.lumine/cli wiki reader restart               # 核验归属后平滑重启 Lumine 阅读器
./.lumine/cli wiki reader stop                  # 核验归属后安全停止（绝不强杀未知 PID）
./.lumine/cli wiki serve [--port 4318]          # 前台模式启动 Lumine 阅读器
./.lumine/cli wiki blueprint                    # 扫描拓扑、技术栈与 9 类文档主题覆盖缺口
./.lumine/cli wiki sync --all                   # 刷新 .lumine/wiki.lock.json 符号级指纹基线
./.lumine/cli wiki audit                        # 深度审计 9 类文档主题、符号锚点、过宽文档、构图清晰度与文字墙
./.lumine/cli wiki lens --range working         # 变更透视：追踪代码变动到符号、受影响 RepoWiki 与未覆盖模块信号
./.lumine/cli wiki export --out dist            # 导出供 HTTP 托管的静态站点
```

详细维护与阅读器安全边界见 [维护同步与阅读器](references/maintenance.md)，采用交付验收见 [采用交付与分层验收](references/delivery.md)。
