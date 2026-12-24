---
name: lumine-knowledge
description: 编写和维护 RepoWiki（docs/repowiki/），执行变更透视（wiki lens）与质量审计（wiki audit）。按明确请求启动、停止、重启、查看或离线导出 Lumine 阅读器。业务产品的“知识库”等通用说法不触发阅读器操作。
---


按根 `AGENTS.md` 的“首次使用 Lumine”核对本次会话的宿主适配，已核对则复用结果，不打断任务。
# lumine-knowledge：RepoWiki 与 Lumine 阅读器

编写或审阅 RepoWiki 文章、指南和技术报告时，读 `writing-guides/writing.md`。撰写导航和状态标签时另读 `writing-guides/ui-copy.md`。路径相对于项目根目录下 `.lumine/root.json` 指定的 `runtime` 目录，未指定时用 `.lumine`。

## 何时操作阅读器

在项目根先看 `.lumine/root.json` 与服务状态。Windows 运行 `node .lumine/wiki.mjs reader start`，其余 Wiki 命令同样用 `node .lumine/wiki.mjs` 代替 `./.lumine/cli wiki`。自定义 `runtime` 时用该目录下的入口。匹配的实例可复用，核对返回的地址、项目和页面再交付。资源缺失或不符时，列出相对路径并核对当前提交和本地修改。已跟踪的文件可从相同版本恢复，缺交的请维护者补齐。没有 Git 证据就说明未知。旧项目优先升级，也可先读 `docs/repowiki/`。启动请求不授权安装全局包、覆盖文件或修改宿主配置。

遇到 `READER_LISTEN_DENIED`，按宿主授权流程申请在 `127.0.0.1` 监听并重试原命令。无法申请时，给出有权限的本机终端可执行的命令。不要把拒绝监听说成端口被占用，或反复换端口。只有 `READER_PORT_CONFLICT` 表示端口占用。


- **启动 / 停止 / 重启 / 查看阅读器**：仅当用户显式指明 **`Lumine 阅读器`**、**`卢米安阅读器`**、**`Lumine 项目阅读器`**、**`Lumine 项目知识阅读器`**、**`RepoWiki 阅读器`** 或 **`Lumine Reader`** 时，调用受控生命周期命令 `./.lumine/cli wiki reader <start|stop|restart|status>`。
- 用户说“**导出离线版 Lumine 阅读器**”或“**导出离线版 RepoWiki 阅读器**”（名称不区分大小写）时，直接运行 `./.lumine/cli wiki export --offline --out "<新目录>"`，无需启动服务。用户未指定位置时，在下载目录下用项目名命名文件夹，重名时追加序号。不要预建或覆盖目录。成功后核实并返回 `index.html` 链接，提醒用户双击打开，复制时保留整个文件夹。
- “知识库”“打开知识库”“知识卡片”等说法可能指业务产品自身的功能。先结合上下文判断，必要时向用户确认。仅凭这些词不能启动或导出 Lumine 阅读器。

## 目录结构与 `zh-CN` 命名规范

- 从 `docs/README.md` 链接到 RepoWiki 总览和方案总览。仅在已有 `docs/references/` 时维护并链接其 `README.md`，说明资料来源、用途和访问限制。资料按需读取，保留原有隔离规则。
- **`docs/repowiki/` 保持 100% 纯净 Markdown**（仅放 `.md`）：
  - `README.md`：项目总览、系统上下文图与阅读地图。
  - `features/`：当前产品功能、适用条件与业务规则。既有功能可直接对照实现记录。
  - `architecture/`：说明当前系统如何运行，包括模块边界、数据流、处理流程、状态变化和模块内的取舍。实现有变化时同步更新。
  - `decisions/`：跨模块、长期约束、选型类或反直觉的全局决策依据（ADR）与已知限制，双向链接到对应 `architecture/` 文档，不在这里写架构机制（小型仓库允许将少量 ADR 就近放进对应 `architecture/` 页）。
  - `guides/`：开发上手、构建测试、排障手册与 AGENTS 授权工程规范（4 个分类子目录名固定使用小写英文）。
- **正文文件名跟随项目语言**：当项目 `locale: zh-CN` 时，新建 `.md` 文件名默认使用简洁简体中文（如 `architecture/系统架构与模块边界.md`、`decisions/数据库选型.md`、`guides/本地开发指南.md`），仅保留 `README.md` 与必要技术专有名词。
- **状态与配置外置**：所有文件与符号级指纹统一保存在 `.lumine/wiki.lock.json`，可选导航编排保存在 `.lumine/wiki-navigation.json`。

## 写作与离线图解

1. **极简 Frontmatter + 行内符号锚点**：每篇 `.md` 只保留 `id`、`title`、`summary`、`question`、`pillars` 等极简头信息，**严禁文末机器元数据块**；行内用 `[handleLogin](source://src/auth/login.ts#handleLogin)` 直达真实代码符号。
2. **技术栈、数据去向、运行限制与图表**按[建库与构图规范](references/建库与构图规范.md)编写。围绕读者的问题选择图或表。保留真实对象，区分声明、导入与实际调用。依赖密集时可只画一个模块的关系，链接到完整矩阵或表格。Mermaid 流程图优先直连或直角转弯，曲线更易追踪时可局部使用。
3. **结构化视图和交互画布**。用 `yaml lumine` 选择内置组件，如图步联动、`codemap`、`decision` 或 `tabs`。需要自定义交互时用 `html lumine`，画布默认展开，HTML 片段自动获得离线样式。普通 `yaml` 和 `html` 代码块只展示源码。示例见[阅读表达](references/阅读表达.md)。
4. **纯 Markdown 5 色语义提示块**：使用 `> [!NOTE]` / `> [!TIP]` / `> [!IMPORTANT]` / `> [!WARNING]` / `> [!CAUTION]`，严禁手写内联 `<div style="...">`。

复核时从目录找一个具体问题，沿正文、图解和源码走一遍。业务页解释谁能做什么、有哪些例外，实现页说明如何判断、失败后怎样恢复，互相链接。遇到模块特例，先告诉用户操作上有什么不同，再核实适用条件。`wiki audit` 提供检查线索，仍需在实际阅读器里核对改动的图。

## 常用维护与阅读器命令

```bash
./.lumine/cli wiki reader start [--port 4318]   # 后台启动或复用 Lumine 阅读器（避让端口冲突）
./.lumine/cli wiki reader status                # 查看 Lumine 阅读器运行状态与地址
./.lumine/cli wiki reader restart               # 核验归属后平滑重启 Lumine 阅读器
./.lumine/cli wiki reader stop                  # 核验归属后安全停止（绝不强杀未知 PID）
./.lumine/cli wiki serve [--port 4318]          # 前台模式启动 Lumine 阅读器
./.lumine/cli wiki blueprint                    # 扫描拓扑、技术栈与 9 类文档主题覆盖缺口
./.lumine/cli wiki sync <doc-id> ...            # 仅刷新已核实页面的 .lumine/wiki.lock.json 指纹
./.lumine/cli wiki audit                        # 检查主题、引用与锚点，提示长文和复杂图解
./.lumine/cli wiki lens --range working         # 变更透视：追踪代码变动到符号、受影响 RepoWiki 与未覆盖模块信号
./.lumine/cli wiki export --out dist            # 导出供 HTTP 托管的静态站点
```

接入或升级时，按[知识交付说明](references/delivery.md)将对应语言的通用协作指南合入项目 RepoWiki，并核对导航和人工修订。完整教程供读者按需查阅，日常任务直接读适用的规范和 Skill。维护与阅读器安全边界见[维护同步与阅读器](references/maintenance.md)。
