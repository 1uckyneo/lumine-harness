# Lumine Harness 源码仓库协作约定

## 适用范围

- 本文件只约束 Lumine Harness 源码仓库本身。
- 本文件不会被复制到采用 Lumine Harness 的目标工程。
- 目标工程使用的入口模板是 `skills/lumine-harness/assets/root/AGENTS.md`。

## 仓库地图

- `skills/lumine-harness/`：唯一规范 Agent Skill，包含入口指令、参考资料、模板、公共 Harness Core、四个日常 Skills 和产品 Adapter。
- `skills/lumine-harness/src/`：Harness Runtime、Adapter、CLI 和运行测试的 TypeScript 唯一源码。
- `skills/lumine-harness/assets/harness/**/*.mjs`、`skills/lumine-harness/assets/opencode/plugins/harness.mjs`、`skills/lumine-harness/scripts/harness-manager.mjs`：由 TypeScript 构建生成的可分发运行产物，禁止直接编辑。
- `skills/lumine-harness/src/adapter-launchers/`：宿主内联启动器的 TypeScript 与协议模板；`assets/codex/hooks.json`、`assets/antigravity/hooks.json`、`assets/qoder/settings.json`、`assets/trae/hooks.json`、`assets/harness/adapters/deepseek-harness/hooks.json` 由 Runtime 构建生成，禁止直接编辑。
- `scripts/check-repo-sync.sh`：校验规范 Skill、名称、版本号和公开说明。改动本仓 `.lumine/root.json` 后，须同步更新 `.lumine/managed.json` 中该文件的 SHA-256 指纹。
- `README.md`、`README.zh-CN.md`：面向使用者的英文和简体中文说明，关键能力、命令和限制必须保持一致。
- `docs/adapter-compatibility.md`、`docs/adapter-compatibility.zh-CN.md`：Adapter 协议、静态就绪、运行证据、成熟度和失败模式的详细说明。
- `SECURITY.md`：安全问题报告和目标工程迁移安全边界。

## 唯一真源与生成关系

- Skill 行为、参考资料、模板、Harness Core、四个日常 Skills 和 Adapter 只在 `skills/lumine-harness/` 中维护。
- 宿主 `node -e` 配置由 `scripts/build-hook-configs.ts` 将 `src/adapter-launchers/` 协议模板与唯一 Node 预检逻辑编译生成；内联启动器不作为额外 `.mjs` 分发入口。
- Runtime、Adapter、CLI 和运行测试必须修改 `skills/lumine-harness/src/` 下的 TypeScript 源码，再运行 `pnpm runtime:build` 生成 `.mjs`；不得直接修补生成产物。
- 修改规范 Skill 或版本号后必须执行：

```bash
bash skills/lumine-harness/scripts/check-skill-package.sh
bash scripts/check-repo-sync.sh
```

## 修改路由

### Skill、模板或工作流

修改 `skills/lumine-harness/`，随后运行校验脚本。不要从某个已采用 Harness 的业务项目反向复制模板。

### Adapter 或宿主能力

- 修改规范 Skill 下的 TypeScript 公共 Core、Adapter、Capability Manifest 和相应测试，再重新生成 Runtime 产物。
- 产品名称只用于真实协议、产品目录、兼容性说明和验证证据。
- 同步更新中英文 Adapter 兼容性文档；README 只保留普通用户需要的能力摘要和入口链接。
- 配置文件存在不等于产品端已经执行；没有真实 Hook、Skill 读取或续跑证据时，不得宣称完整兼容。

### 用户文档

- 用户安装、首次采用、日常流程或兼容性说明发生变化时，同步修改 `README.md` 与 `README.zh-CN.md`。
- README 面向普通使用者；源码结构、同步规则和维护约束留在本文件。
- 终端命令与发送给 Agent 的自然语言必须明确区分。
- 不把目标工程默认称为 Workspace 仓库：单仓使用仓库根目录，多仓使用能覆盖全部关联仓库的共同父目录；共同父目录本身可以不是 Git 仓库。

## 名称与技术口径

- Lumine 中文写作“卢米安”。
- 不使用“卢米安的 Harness”“Lumine's Harness”等个人所有关系表达。
- 公共 Core、Skills、模板和工作流保持模型与 Agent 产品中立。
- 公共流程中禁止绑定具体模型 ID，或把 Codex、Claude、Gemini 等产品写成固定执行主体。
- 模型负责语义理解、判断和内容生成；Agent 负责组装上下文、选择 Skill、调用工具并推进阶段；Adapter 和宿主负责生命周期与协议转换。
- 产品名称可以出现在 Adapter、官方路径、依赖包名、兼容性说明和真实验证记录中。
- 目标工程根 `AGENTS.md` 保留项目基础约束、规则效力与按任务必读路由；详细工程规范、示例、实现知识和使用指南各在适用主题维护一份正文。模板不得生成自链、重复地图或未核实的项目规则；升级逐项核对旧规则去向与效力，人工文件保留不等于合同已对齐。不默认生成根 `ARCHITECTURE.md`；旧文件先归位独有内容并修复引用，无法安全退休则保留报告。
- 生成到目标工程的 `.agents/skills` 是唯一公共 Skill 内容真源；不要生成产品级 Rules、Skill 正文副本或产品级 Skill 投影。无法原生发现该目录的宿主由 Adapter 按需路由并要求实际读取规范文件。
- Repo Wiki 按职责区分现状、已确认领域语言与长期决定、使用指南、AGENTS 授权规范和示例；确认的语言不证明实现。Spec／Plan／Wiki／Validation 各维护一处正文，不另建 domain/decisions 台账；Wiki 不能替代源码、测试、运行或验收证据。

## 首次采用安全边界

- 首次采用必须先 Inspect，再向用户提交 Migration Proposal；用户确认前不能写目标工程。
- 迁移提案必须列明将创建、替换、保留和备份的文件，以及所选 Adapter 的能力边界。
- 不修改与 Harness 采用无关的业务代码，不覆盖用户未提交修改。
- 不自动提交、推送、修改远端、切换分支、stash、reset 或改写 Git 历史。
- Git 目标依赖 diff 和历史回看迁移变更；Git 与非 Git 目标均通过独立迁移提案和 `.lumine-migrations/` 中的恢复日志保护覆盖操作。
- DeepSeek Harness 等需要用户级配置或外部插件安装的 Adapter 必须单独获得授权，不能在普通 Adopt 中静默修改用户环境。
- 任何敏感信息、私有路径、Token 或客户数据都不得进入模板、示例、Wiki 文档或公开材料。

## 仓库验证

分发 Runtime 接受 Node.js 22.18.0 或更新的正式版本。维护源码和重新生成 Runtime 还需满足锁定的 pnpm 和构建依赖要求，建议选用已经验证的 Node.js LTS 发行版。对外 Node 入口应在导入实现和执行操作前检查实际进程。可在 CLI 启动器或外部 Hook 的启动环境设置 `LUMINE_NODE` 为首选 Node 可执行文件的绝对路径。嵌入式宿主按实际 Runtime API 和宿主证据判断，不把 Bun 的 Node 兼容版本字段当作 Node 验证。升级不修改业务工程的 Node 配置。

修改完成后至少运行：

```bash
pnpm runtime:typecheck
pnpm runtime:build
pnpm runtime:check
pnpm runtime:test
bash skills/lumine-harness/scripts/check-skill-package.sh
bash scripts/check-repo-sync.sh
```

验证要求：

- 英文和中文 README 的安装方式、工作流、命令和产品边界一致。
- 公共资产不存在具体模型绑定或产品固定执行主体。
- Adapter 能力声明、实现、测试和公开说明一致。
- TypeScript 是运行逻辑的唯一源码；生成的 `.mjs` 与源码和构建清单无漂移。
- 不把 `not applicable`、需要人工设置或仅有配置文件的状态写成验证通过。

## Git 与交付

- 保留工作树中不属于当前任务的修改，不使用破坏性命令清理它们。
- 只有用户明确要求时才提交或推送。
- GitHub `origin` 是 skills.sh 收录和国际用户安装使用的规范发布源；Gitee `gitee` 是面向中国大陆用户的同步镜像。
- 对外发布时必须将同一 `main` 提交和需要发布的 tags 推送到 GitHub 与 Gitee，并核对两边远端 HEAD 一致。
- 中英文 README 的主安装步骤必须直接展示 GitHub 与 Gitee 两个来源，不得把 Gitee 命令只放在折叠参考区。
- 收尾时报告修改范围、执行的检查、未验证的产品端步骤和仍需人工完成的事项。

## 首次使用 Lumine

本会话首次处理本项目的 Lumine 任务时，只用当前系统上下文明确的宿主产品或本会话可信事件识别宿主。只传产品标识，不提取系统提示。模型名、历史记录、`check current` 或目录不能证明当前宿主。身份不明或冲突时跳过。

在项目根执行 `node skills/lumine-harness/assets/harness/adapter-cli.mjs adapter check <产品标识> --json`。仅在有效 `selectedAdapters` 未选该产品且 `products[0].setup.status` 为 `not_selected` 时，提醒维护者保留原有选择并补接。已选缺件、需个人设置、版本未列出或检查失败分别说明，缺少实测不代表缺少适配。提示只随答复给一次，不拦截任务、不自动安装或改配置。换项目、宿主、分支配置变化或用户要求时复查。

Windows 用 Node.js 22.18.0 或更新正式版，`node skills/lumine-harness/assets/harness/wiki.mjs reader start` 启动随仓阅读器。下文 `./.lumine/cli wiki` 可换为 `node skills/lumine-harness/assets/harness/wiki.mjs`，`verify` 和 `plan` 用 `node skills/lumine-harness/assets/harness/core/workflow-cli.mjs` 后接原子命令与参数。

## 本仓自用

- 本仓配置与运行入口在 `.lumine/`，中文优先；`.lumine/cli` 运行构建后的 Runtime。
- **修改 Core、Skill、方案包契约或 Lumine 阅读器前必读**：[架构演进与反膨胀宪章](docs/repowiki/guides/架构演进与反膨胀宪章.md)（防止历史膨胀反模式复燃，同时守住高表现力 HTML 阅读器与 `AGENTS.md` ≤ 120–150 行精简地图底线）。
- 按意图读取 `.agents/skills/lumine-*/SKILL.md`。规格与拆解用 `lumine-plan`，设计用 `lumine-design`，实施、审查和验收用 `lumine-run`，知识与阅读器用 `lumine-knowledge`。仅在 `skills/lumine-harness/assets/skills/lumine-*/SKILL.md.template` 维护中文入口，修改后运行 `pnpm runtime:build` 生成本仓四个实体入口。仅本仓的参考资料和 vendor 目录用相对软链接。
- [项目资料导航](docs/README.md) 链接到纯 Markdown 的 [RepoWiki](docs/repowiki/README.md)、[进行中方案](docs/plans/README.md)和[归档方案](docs/plans/archive/README.md)。文档目录统一用 `README.md` 作入口，尊重总览中已有的目录顺序。方案包按 `specs/`、`design/`（按需）、`tasks/`、`validation/` 分工。
- 本仓同样遵循[阶段交接指导](skills/lumine-harness/assets/skills/lumine-plan/references/stage-handoff.md)：重大产品/架构变更在 `docs/plans/` 经人类确认后实施，关键技术选型可直接写在 `specs/`；阶段内自主推进。明确的局部修复、规则维护和仅诊断按自身范围处理，仅诊断不自动修复。
- 知识真源使用纯 Markdown、离线 Mermaid 图解、5 色 GFM Alerts、结构化 `yaml lumine` 与默认展开的 `html lumine` 交互画布；所有文件与符号指纹统一保存在单一 `.lumine/wiki.lock.json`，运行 `./.lumine/cli wiki reader start`（支持 `status | restart | stop`，或前台 `wiki serve`）启动 **Lumine 阅读器**（`项目知识 | 项目方案 | 变更透视`），运行 `./.lumine/cli verify` 执行一键客观验收。
- `.lumine/wiki.lock.json`、`.lumine/wiki-navigation.json`、`.lumine/project-checks/` 是项目资产；`.lumine/local/` 含本机态与受保护私有材料，不能整体当作随意清理的缓存。
- 初始化维护、日常 Runtime 与阅读器分别构建，本仓直接使用规范包的 assets/wiki-reader，目标工程随 Git 交付 .lumine/wiki-reader/ 和受管指纹；旧格式只由独立迁移模块读取。
- 收尾时按自动化测试、运行/实机、知识同步与人工验收分层报告。用户可手改或在对话中整批、逐项验收，Agent 只记录用户明确的决定。
