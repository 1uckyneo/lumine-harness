# 如何与团队共享 Open Artifacts 设计

[Open Artifacts 官网](https://open-artifacts.ai/zh/)提供产品说明。团队可以分享设计文件，未安装工具的成员也能依据已确认的规格继续开发。

## 共享哪些文件

- 需要随方案共享的工程放在 `docs/plans/<方案名称>/design/open-artifacts/<名称>/`。已有的 `design/<目录>/` 和 `.lumine/project.json` 中的 `design.openArtifactDir` 仍受支持，无需搬迁。
- 只共享设计源文件和团队需要的导出文件。用 `.gitignore` 排除 `**/.artifact.json`、`**/_agent/` 以及本机注册、分享通道和服务历史等私有信息。
- 设计确认后，在 `docs/plans/<方案名称>/specs/<模块规格名>.md` 记录交互规则、状态和相对链接。需要让成员直接看效果时，可用 Open Artifacts 导出单文件 `.html` 或 `.png` 放在 `design/` 中。

## 按当前环境继续工作

已安装时，按本机 Open Artifacts 的 `SKILL.md` 和工具返回的 `instructions` 创建、接手、编辑、校验和导出。避免在 Lumine 里重复维护第三方协议或版本相关的 JSON 结构。

未安装时，先读 `specs/<模块规格名>.md`，再查看 `design/open-artifacts/<名称>/` 中实际可读的文本、标记、样式和导出文件。按确认的规格实现界面，无需假定文件名、格式版本或安装工具。

用户明确要求创建或实时编辑工程而本机缺少工具时，保留原文件，说明能读取的内容。查阅官网当前说明，核对宿主支持的插件或独立 Skill。不要自动安装，也不要将个人工具状态写进团队配置或 RepoWiki。
