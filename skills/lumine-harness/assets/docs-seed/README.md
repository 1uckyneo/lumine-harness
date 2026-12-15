# 项目资料导航

- [项目知识（RepoWiki）](<{{wiki_docs_entry}}>) 介绍已交付功能、系统架构、长期决定和开发运行方法。可在 Lumine 阅读器中查看图解、交互画布和关联源码。
- [方案与计划](./plans/README.md) 列出当前方案，供团队审阅规格、设计和任务，跟踪实施与验收进度。

## 常用阅读器与验收命令

```bash
./.lumine/cli wiki reader start    # 启动 Lumine 阅读器（支持 status | restart | stop）
./.lumine/cli wiki lens            # 查看当前改动影响哪些源码符号与 RepoWiki 页面
./.lumine/cli plan list            # 查看当前进行中的方案与计划包
./.lumine/cli verify               # 一键执行项目健康、RepoWiki 校验、方案包检查、UI taste 与配置验证命令
```
