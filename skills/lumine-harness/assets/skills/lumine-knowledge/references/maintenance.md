# RepoWiki 维护同步与 Lumine 阅读器生命周期

在 Windows 上把下文的 `./.lumine/cli wiki` 换成 `node .lumine/wiki.mjs`。用项目提交的 `.lumine/wiki-reader/`，排障按 [阅读器入口](../SKILL.md) 执行。

## 一、唯一真源与持久化边界

- **纯 Markdown 目录**。在 `docs/repowiki/` 下只放 `.md` 文件。正文可使用精简的 Frontmatter、行内 `[标签](source://path#symbol)`、离线 Mermaid 图解、`yaml lumine` 结构化视图和默认展开的 `html lumine` 交互画布。
- **单一锁文件**：所有文件与符号级指纹统一保存在 `.lumine/wiki.lock.json`；同一源码文件修改无关函数时不误触发过期。
- **可选导航配置**：`.lumine/wiki-navigation.json` 定义首页 `overview`、三大阅读分区（`understand` / `operate` / `reference`）与 AGENTS 授权规范列表 `norms`（兼容回退读取旧路径，新建一律写入 `.lumine/wiki-navigation.json`）。
- **隐私与边界**：严守 `.gitignore` 与排除规则，绝不把凭据、密钥、私有路径或 `.lumine/local/` 中的本机态写入共享 RepoWiki。

## 二、Lumine 阅读器可控生命周期与防误触发约束

### 1. 显式命名触发边界（严禁抢占业务词）

- **命中范围**：仅当用户明确提到 **`Lumine 阅读器`**、**`卢米安阅读器`**、**`Lumine 项目阅读器`**、**`Lumine 项目知识阅读器`**、**`RepoWiki 阅读器`** 或 **`Lumine Reader`**（以及对应“启动/打开/查看/重启/停止/状态”动作）时，执行本节阅读器启停流程。
- “知识库”“知识库阅读器”“知识卡片”等也可能指项目本身的功能。仅凭这些词不得启动 Lumine 阅读器。先结合上下文判断，仍有歧义时再询问。
- **仅看文档不启服务**：只需检索、阅读 Markdown 或同步正文时，无需启动 HTTP 服务；启动阅读器也不会触发建库或改写正文。

### 2. 受控启停命令

Lumine Runtime 原生提供受控后台生命周期命令（状态记录在 `.lumine/local/wiki/reader-server.json`，日志在 `.lumine/local/wiki/reader-server.log`）：

```bash
./.lumine/cli wiki reader start [--port 4318] [--json]    # 启动（已运行则直接复用，端口被无关进程占用自动递增寻址）
./.lumine/cli wiki reader status [--json]                 # 查询当前项目阅读器运行状态与地址
./.lumine/cli wiki reader restart [--port 4318] [--json]  # 核验归属后平滑重启
./.lumine/cli wiki reader stop [--json]                   # 核验进程归属后安全停止（绝不强杀未知 PID）
./.lumine/cli wiki serve [--port 4318]                    # 前台调试模式（适合需要直接观测 stdout/stderr 的终端）
```

安全与归属硬规则：
- 只监听 `127.0.0.1` 回环地址，不扩大监听范围；并发启停通过 `.lumine/local/wiki/reader-server.lock.d` 原子锁串行保护。
- 通过 `/api/config` 的单向 `rootHash` 与精确 `--root` 参数区分项目归属：`start` / `restart` / `stop` 会自动回收本项目残留的脱管阅读器孤儿进程，但绝不触碰其他项目实例，也绝不执行 `pkill node` 或按端口盲杀未知进程。
- 启动探活失败时自动回滚终止刚拉起的子进程，绝不留下未登记孤儿端口。
- 仅修改 Markdown 正文后刷新浏览器页面即可；Runtime 或静态资源更新后执行 `wiki reader restart`。
- 启动完成后向用户汇报实际 URL、PID 以及“复用已有实例 / 新启动 / 已避让端口冲突”的真实状态；仅完成 HTTP 探活只报告服务可达，不冒充浏览器视觉验收。

### 3. 离线导出

`wiki export --offline --out "<新目录>"` 直接生成文件夹。本机运行的阅读器还可从右上角下载 ZIP，完整解压后双击 `index.html`。两种方式都保留导出时的内容和文档引用的可读源码，更新后需重新导出。用户明确要求排除源码时才加 `--no-sources`，文档正文仍按原样保留。

## 三、日常维护与增量同步命令

项目根目录的 `./.lumine/cli version` 可离线查看当前项目与本机全局 Skill 的安装版本。旧版项目可能尚无此命令，可查看 `.lumine/root.json` 中的 `distributionVersion`。更新全局 Skill 后，已有项目仍需单独升级。

```bash
./.lumine/cli wiki blueprint --json        # 列出项目清单、候选主题和待核实的知识缺口
./.lumine/cli wiki query "目标问题"         # 按问题检索 RepoWiki 卡片与章节
./.lumine/cli wiki show <id>               # 查看单篇知识详情与来源状态
./.lumine/cli wiki related <id>            # 查看双向关联文档
./.lumine/cli wiki lens --range working    # 变更透视：追踪代码变动、受影响 RepoWiki 与未覆盖模块结构信号
./.lumine/cli wiki sync <doc-id> ...       # 校验富文本块与符号锚点并刷新 .lumine/wiki.lock.json
./.lumine/cli wiki check                   # 检查链接、符号锚点、导航与锁文件一致性
./.lumine/cli wiki audit                   # 检查符号锚点，提示可能需要拆分或补充图解的页面
./.lumine/cli wiki migrate                 # 将旧版尾注格式无损迁移为极简 Markdown + wiki.lock.json
./.lumine/cli wiki export --out <dir>      # 导出供 HTTP 托管的静态站点
```

## 四、按影响范围维护与结构演进（不僵化、不盲目重建全库）

1. **先用 `wiki lens` 定位影响与结构信号**：代码交付后运行 `./.lumine/cli wiki lens --range working`，核对命中的符号、受影响的 RepoWiki 页面以及「结构信号（未覆盖改动模块）」。文档有改动、来源指纹为 `current` 时，Agent 仍应核实正文与图解能否准确反映当前行为。若仅格式化或注释变动且行为不变，核实后执行 `./.lumine/cli wiki sync <doc-id> ...` 仅刷新已核对的页面，全库复核后才用 `--all`；若角色、条件、状态、接口或行为有变，必须同步更新正文、图解、摘要与符号锚点。
2. **按内容类型升格并做里程碑结构复核**：实施时同步已核实的变化。全部签收后，复核还有哪些长期知识需要补充，按需更新 `docs/repowiki/`（产品功能与业务规则进 `features/`；现有架构与模块内取舍进 `architecture/`；跨模块/选型类全局 ADR 进 `decisions/`，小项目可就近放 `architecture/`；规范与运维进 `guides/`）。每次里程碑归档前逐项复核结构：是否有新模块需要新文档、是否有文档触发 `DOC_TOO_BROAD` 或覆盖多主题该拆、是否有过薄文档该合、标题是否失配该改名、是否放错目录、`.lumine/wiki-navigation.json` 是否同步调整（拆合改名一律保留稳定 `id`、用 `git mv` 并修引用），复核结论记入 `validation/`，再执行 `./.lumine/cli plan archive <方案名称>`。归档成功后，按 `lumine-run` 同步进行中和已归档两份方案目录。
3. **复核改动。** 运行 `./.lumine/cli verify` 和 `./.lumine/cli wiki audit`。按[建库与构图规范](建库与构图规范.md)检查受影响的目录、链接落点和实图。修改公共渲染规则时，扩大到现有图集和可能受影响的导出方式。报告看过的范围和无法实测的部分。

建库、命名与 Mermaid 构图规范见 [建库与构图规范](建库与构图规范.md)，结构化视图与交互画布细则见 [阅读表达](阅读表达.md)。
